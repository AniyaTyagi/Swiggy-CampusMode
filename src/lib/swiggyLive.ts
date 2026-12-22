import { isSupabaseConfigured, supabase } from './supabase'
import type { Food } from './catalog'

/** Optional, read-only "Swiggy live" menu through the swiggy-mcp Edge Function. Never adds to cart or orders. */

export type LiveItem = {
  id: string
  name: string
  price: number
  restaurant: string
  rating: number
  time: number
  veg: boolean | null
  image?: string
  description?: string
  category?: string
}

export type SwiggyStatus = { enabled: boolean; connected: boolean }

export type SwiggySearchResult =
  | { ok: true; items: LiveItem[] }
  | { ok: false; reason: 'not_connected' | 'reconnect' | 'setup_required' | 'unavailable'; detail: string }

const PLACEHOLDER_IMAGE = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="140" height="140"><rect width="140" height="140" fill="#fff1e6"/><text x="70" y="82" font-size="48" text-anchor="middle">🍽️</text></svg>')}`

const PENDING_KEY = 'kuchkhaaye.swiggyPending'

async function invoke(body: Record<string, unknown>): Promise<{ status: number; data: Record<string, unknown> }> {
  if (!isSupabaseConfigured || !supabase) return { status: 503, data: { error: 'Swiggy live needs Supabase mode.' } }
  const { data, error } = await supabase.functions.invoke('swiggy-mcp', { body })
  if (!error) return { status: 200, data: (data ?? {}) as Record<string, unknown> }
  const response = (error as { context?: unknown }).context
  if (response instanceof Response) {
    try { return { status: response.status, data: (await response.json()) as Record<string, unknown> } } catch { /* fall through */ }
    return { status: response.status, data: {} }
  }
  return { status: 503, data: { error: 'Swiggy live is unreachable.' } }
}

export async function getSwiggyStatus(): Promise<SwiggyStatus> {
  const { status, data } = await invoke({ action: 'status' })
  if (status !== 200) return { enabled: false, connected: false }
  return { enabled: data.enabled === true, connected: data.connected === true }
}

/** Returns the Swiggy sign-in URL; the caller sends the browser there. */
export async function startSwiggyConnect(): Promise<string> {
  const { status, data } = await invoke({ action: 'connect' })
  const url = data.authorizationUrl
  if (status !== 200 || typeof url !== 'string' || !/^https?:\/\//.test(url)) {
    throw new Error(typeof data.detail === 'string' ? data.detail : typeof data.error === 'string' ? data.error : 'Could not start the Swiggy connection.')
  }
  try { sessionStorage.setItem(PENDING_KEY, '1') } catch { /* private mode: the callback still works */ }
  return url
}

export async function finishSwiggyConnect(code: string, state: string): Promise<void> {
  const { status, data } = await invoke({ action: 'callback', code, state })
  if (status !== 200) throw new Error(typeof data.error === 'string' ? data.error : 'Could not finish connecting Swiggy.')
  try { sessionStorage.removeItem(PENDING_KEY) } catch { /* ignore */ }
}

export async function disconnectSwiggy(): Promise<void> {
  await invoke({ action: 'disconnect' })
}

/** Reads ?code=...&state=... after Swiggy redirects back. Only trusted when we started a sign-in in this tab. */
export function readSwiggyReturn(search: string, pending: boolean): { code: string; state: string } | null {
  const params = new URLSearchParams(search)
  const code = params.get('code')
  const state = params.get('state')
  if (!pending || !code || !state || code.length > 2048 || state.length > 256) return null
  return { code, state }
}

export function isSwiggySignInPending(): boolean {
  try { return sessionStorage.getItem(PENDING_KEY) === '1' } catch { return false }
}

export async function searchSwiggy(query: string): Promise<SwiggySearchResult> {
  const { status, data } = await invoke({ action: 'recommend', query })
  if (status === 200 && Array.isArray(data.items)) return { ok: true, items: data.items as LiveItem[] }
  const detail = typeof data.detail === 'string' ? data.detail : ''
  if (status === 409) return { ok: false, reason: 'not_connected', detail: 'Connect Swiggy first.' }
  if (status === 401 || data.error === 'reconnect') return { ok: false, reason: 'reconnect', detail: 'Your Swiggy session expired. Please reconnect.' }
  if (data.error === 'setup_required') return { ok: false, reason: 'setup_required', detail: detail || 'Swiggy live is not fully configured on the server.' }
  return { ok: false, reason: 'unavailable', detail: detail || (typeof data.error === 'string' ? data.error : 'Swiggy live is unavailable right now.') }
}

/** Converts Swiggy dishes into the app's Food shape. Dishes whose veg/non-veg label is unknown never pass a diet filter. */
export function liveItemsToFoods(items: LiveItem[], diet: { vegetarian: boolean; nonVegetarian: boolean }): { foods: Food[]; unlabelled: number } {
  let unlabelled = 0
  const foods: Food[] = []
  for (const item of items) {
    if ((diet.vegetarian || diet.nonVegetarian) && item.veg === null) { unlabelled += 1; continue }
    if (diet.vegetarian && item.veg !== true) continue
    if (diet.nonVegetarian && item.veg !== false) continue
    foods.push({
      id: `swiggy:${item.id}`,
      name: item.name,
      description: item.description,
      restaurant: item.restaurant,
      cuisine: 'Swiggy',
      category: item.category,
      price: item.price,
      rating: item.rating,
      time: item.time,
      image: item.image ?? PLACEHOLDER_IMAGE,
      veg: item.veg === true,
      spicy: /\b(spicy|chilli|chili|schezwan|peri[\s-]?peri)\b/i.test(`${item.name} ${item.description ?? ''}`),
      tags: [],
      reason: '',
      available: true,
      source: 'swiggy',
    })
  }
  return { foods, unlabelled }
}
