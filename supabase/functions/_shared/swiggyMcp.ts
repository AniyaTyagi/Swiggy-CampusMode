/**
 * Minimal, dependency-free client for the Swiggy MCP servers (https://mcp.swiggy.com/food ...).
 * Runs unchanged in Deno (Supabase Edge Functions) and Node (tests).
 *
 * IMPORTANT: written from Swiggy's public documentation, not against the live service.
 * Tool names and response shapes are discovered at runtime and mapped tolerantly; verify them
 * against the real server (see README "Swiggy MCP") before relying on the output.
 */

export const DEFAULT_SWIGGY_FOOD_URL = 'https://mcp.swiggy.com/food'
const MCP_PROTOCOL_VERSION = '2025-06-18'

type FetchLike = typeof fetch

export class McpError extends Error {
  code?: string | number
  status?: number
  constructor(message: string, code?: string | number, status?: number) {
    super(message)
    this.name = 'McpError'
    this.code = code
    this.status = status
  }
}

/* ------------------------------------------------------------------ crypto helpers */

export function base64url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export function randomToken(byteLength = 32): string {
  return base64url(crypto.getRandomValues(new Uint8Array(byteLength)))
}

export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(48)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return { verifier, challenge: base64url(new Uint8Array(digest)) }
}

async function importKey(keyBase64: string): Promise<CryptoKey> {
  const raw = fromBase64(keyBase64)
  if (raw.length !== 32) throw new McpError('SWIGGY_TOKEN_KEY must be 32 random bytes, base64 encoded.')
  return crypto.subtle.importKey('raw', raw.buffer as ArrayBuffer, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

/** AES-256-GCM. Output is base64url(iv || ciphertext). Tokens are never stored in plain text. */
export async function encryptSecret(plain: string, keyBase64: string): Promise<string> {
  const key = await importKey(keyBase64)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain)))
  const out = new Uint8Array(iv.length + cipher.length)
  out.set(iv)
  out.set(cipher, iv.length)
  return base64url(out)
}

export async function decryptSecret(blob: string, keyBase64: string): Promise<string> {
  const key = await importKey(keyBase64)
  const data = fromBase64(blob)
  if (data.length < 13) throw new McpError('Stored secret is corrupted.')
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12))
  return new TextDecoder().decode(plain)
}

/* ------------------------------------------------------------------ OAuth 2.1 (discovery, DCR, PKCE) */

export type OAuthMetadata = {
  issuer?: string
  authorization_endpoint: string
  token_endpoint: string
  registration_endpoint?: string
  code_challenge_methods_supported?: string[]
}

export type TokenSet = { access_token: string; refresh_token?: string; expires_at: number; scope?: string }

function assertSecureUrl(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new McpError(`OAuth metadata is missing ${label}.`)
  const url = new URL(value)
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new McpError(`${label} must use https.`)
  return value
}

async function getJson(url: string, fetchImpl: FetchLike): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
    if (!response.ok) return null
    return (await response.json()) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function discoverOAuth(serverUrl: string, fetchImpl: FetchLike = fetch): Promise<OAuthMetadata> {
  const server = new URL(serverUrl)
  const path = server.pathname.replace(/\/$/, '')
  let issuer = server.origin
  const resource = (await getJson(`${server.origin}/.well-known/oauth-protected-resource${path}`, fetchImpl))
    ?? (await getJson(`${server.origin}/.well-known/oauth-protected-resource`, fetchImpl))
  const servers = resource?.authorization_servers
  if (Array.isArray(servers) && typeof servers[0] === 'string') issuer = servers[0]
  const issuerUrl = new URL(issuer)
  const issuerPath = issuerUrl.pathname.replace(/\/$/, '')
  const metadata = (await getJson(`${issuerUrl.origin}/.well-known/oauth-authorization-server${issuerPath}`, fetchImpl))
    ?? (await getJson(`${issuerUrl.origin}/.well-known/openid-configuration${issuerPath}`, fetchImpl))
  if (!metadata) throw new McpError('Could not discover the Swiggy sign-in service.', 'oauth_discovery')
  const methods = metadata.code_challenge_methods_supported
  if (Array.isArray(methods) && !methods.includes('S256')) throw new McpError('Swiggy sign-in does not support PKCE (S256).', 'oauth_pkce')
  return {
    issuer: typeof metadata.issuer === 'string' ? metadata.issuer : undefined,
    authorization_endpoint: assertSecureUrl(metadata.authorization_endpoint, 'authorization_endpoint'),
    token_endpoint: assertSecureUrl(metadata.token_endpoint, 'token_endpoint'),
    registration_endpoint: typeof metadata.registration_endpoint === 'string' ? assertSecureUrl(metadata.registration_endpoint, 'registration_endpoint') : undefined,
    code_challenge_methods_supported: Array.isArray(methods) ? (methods as string[]) : undefined,
  }
}

export async function registerClient(
  metadata: OAuthMetadata,
  redirectUri: string,
  clientName: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ client_id: string; client_secret?: string }> {
  if (!metadata.registration_endpoint) {
    throw new McpError('Swiggy does not allow dynamic client registration. Set SWIGGY_CLIENT_ID.', 'oauth_registration')
  }
  const response = await fetchImpl(metadata.registration_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new McpError(`Client registration was refused (HTTP ${response.status}). The redirect URI may need to be allow-listed by Swiggy.`, 'oauth_registration', response.status)
  const body = (await response.json()) as { client_id?: string; client_secret?: string }
  if (!body.client_id) throw new McpError('Client registration returned no client_id.', 'oauth_registration')
  return { client_id: body.client_id, client_secret: body.client_secret }
}

export function buildAuthorizationUrl(
  metadata: OAuthMetadata,
  input: { clientId: string; redirectUri: string; state: string; challenge: string; resource: string; scope?: string },
): string {
  const url = new URL(metadata.authorization_endpoint)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', input.clientId)
  url.searchParams.set('redirect_uri', input.redirectUri)
  url.searchParams.set('state', input.state)
  url.searchParams.set('code_challenge', input.challenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('resource', input.resource)
  if (input.scope) url.searchParams.set('scope', input.scope)
  return url.toString()
}

async function tokenRequest(metadata: OAuthMetadata, form: Record<string, string>, fetchImpl: FetchLike): Promise<TokenSet> {
  const response = await fetchImpl(metadata.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(form).toString(),
    signal: AbortSignal.timeout(8000),
  })
  if (!response.ok) throw new McpError(`Swiggy sign-in was rejected (HTTP ${response.status}).`, 'oauth_token', response.status)
  const body = (await response.json()) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string }
  if (!body.access_token) throw new McpError('Swiggy sign-in returned no access token.', 'oauth_token')
  const seconds = Number.isFinite(Number(body.expires_in)) && Number(body.expires_in) > 0 ? Number(body.expires_in) : 3600
  return { access_token: body.access_token, refresh_token: body.refresh_token, expires_at: Date.now() + seconds * 1000, scope: body.scope }
}

export function exchangeCode(
  metadata: OAuthMetadata,
  input: { clientId: string; clientSecret?: string; code: string; verifier: string; redirectUri: string; resource: string },
  fetchImpl: FetchLike = fetch,
): Promise<TokenSet> {
  const form: Record<string, string> = {
    grant_type: 'authorization_code', code: input.code, redirect_uri: input.redirectUri,
    client_id: input.clientId, code_verifier: input.verifier, resource: input.resource,
  }
  if (input.clientSecret) form.client_secret = input.clientSecret
  return tokenRequest(metadata, form, fetchImpl)
}

export async function refreshAccessToken(
  metadata: OAuthMetadata,
  input: { clientId: string; clientSecret?: string; refreshToken: string; resource: string },
  fetchImpl: FetchLike = fetch,
): Promise<TokenSet> {
  const form: Record<string, string> = { grant_type: 'refresh_token', refresh_token: input.refreshToken, client_id: input.clientId, resource: input.resource }
  if (input.clientSecret) form.client_secret = input.clientSecret
  const tokens = await tokenRequest(metadata, form, fetchImpl)
  return { ...tokens, refresh_token: tokens.refresh_token ?? input.refreshToken }
}

/* ------------------------------------------------------------------ MCP over Streamable HTTP */

export type McpTool = {
  name: string
  description?: string
  inputSchema?: { type?: string; properties?: Record<string, { type?: string | string[]; description?: string }>; required?: string[] }
}

export type McpToolResult = {
  content?: { type: string; text?: string }[]
  structuredContent?: unknown
  isError?: boolean
}

function parseRpcBody(text: string, contentType: string, id: number): { result?: unknown; error?: { code?: number; message?: string } } {
  if (contentType.includes('text/event-stream')) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n')
      if (!data) continue
      try {
        const message = JSON.parse(data)
        if (message && message.id === id && ('result' in message || 'error' in message)) return message
      } catch { /* ignore keep-alives */ }
    }
    throw new McpError('MCP server closed the stream without a response.', 'mcp_empty')
  }
  const message = JSON.parse(text)
  return Array.isArray(message) ? (message.find((entry) => entry.id === id) ?? {}) : message
}

export class McpClient {
  private sessionId: string | null = null
  private nextId = 1
  private ready = false

  private readonly url: string
  private readonly accessToken: string
  private readonly fetchImpl: FetchLike
  private readonly timeoutMs: number

  constructor(url: string, accessToken: string, fetchImpl: FetchLike = fetch, timeoutMs = 10000) {
    this.url = url
    this.accessToken = accessToken
    this.fetchImpl = fetchImpl
    this.timeoutMs = timeoutMs
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${this.accessToken}`,
      'MCP-Protocol-Version': MCP_PROTOCOL_VERSION,
    }
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId
    return headers
  }

  private async post(body: unknown): Promise<Response> {
    const response = await this.fetchImpl(this.url, { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(this.timeoutMs) })
    const session = response.headers.get('mcp-session-id')
    if (session) this.sessionId = session
    if (response.status === 401 || response.status === 403) throw new McpError('Swiggy session expired. Please reconnect.', 'unauthorized', response.status)
    if (response.status === 429) throw new McpError('Swiggy is rate limiting requests. Try again shortly.', 'rate_limited', 429)
    return response
  }

  private async rpc<T>(method: string, params?: unknown): Promise<T> {
    const id = this.nextId++
    const response = await this.post({ jsonrpc: '2.0', id, method, params })
    if (!response.ok) throw new McpError(`Swiggy MCP returned HTTP ${response.status}.`, 'http_error', response.status)
    const message = parseRpcBody(await response.text(), response.headers.get('content-type') ?? '', id)
    if (message.error) throw new McpError(message.error.message ?? 'MCP error', message.error.code)
    return message.result as T
  }

  async initialize(): Promise<void> {
    if (this.ready) return
    await this.rpc('initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'kuchkhaaye-campus-mode', version: '1.0.0' },
    })
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' })
    this.ready = true
  }

  async listTools(): Promise<McpTool[]> {
    await this.initialize()
    const tools: McpTool[] = []
    let cursor: string | undefined
    for (let page = 0; page < 10; page += 1) {
      const result = await this.rpc<{ tools?: McpTool[]; nextCursor?: string }>('tools/list', cursor ? { cursor } : {})
      tools.push(...(result.tools ?? []))
      if (!result.nextCursor) break
      cursor = result.nextCursor
    }
    return tools
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    await this.initialize()
    return this.rpc<McpToolResult>('tools/call', { name, arguments: args })
  }
}

/* ------------------------------------------------------------------ tool discovery and arguments */

/** Picks the restaurant/dish search tool. `override` (SWIGGY_TOOL_SEARCH) always wins. */
export function pickSearchTool(tools: McpTool[], override?: string | null): McpTool | null {
  if (override) return tools.find((tool) => tool.name === override) ?? null
  let best: { tool: McpTool; score: number } | null = null
  for (const tool of tools) {
    const name = tool.name.toLowerCase()
    const description = (tool.description ?? '').toLowerCase()
    let score = 0
    if (/search|find|discover|browse/.test(name)) score += 3
    if (/dish|menu|food|restaurant/.test(name)) score += 2
    if (/search|find/.test(description)) score += 1
    if (/dish|menu/.test(name)) score += 1
    if (/cart|order|checkout|pay|cancel|track|address|book|reserve/.test(name)) score -= 6
    if (score >= 4 && (!best || score > best.score)) best = { tool, score }
  }
  return best?.tool ?? null
}

const QUERY_KEYS = /^(query|q|search|search_query|searchquery|keyword|keywords|text|dish|term|dish_name)$/i
const LIMIT_KEYS = /^(limit|page_size|pagesize|max_results|count|top_n)$/i

/** Fills a tool's input schema from what we know. Anything required that we cannot fill is reported, never guessed. */
export function buildToolArgs(tool: McpTool, input: { query: string; extra?: Record<string, unknown> }): { args: Record<string, unknown>; missing: string[] } {
  const properties = tool.inputSchema?.properties ?? {}
  const args: Record<string, unknown> = {}
  for (const [key, schema] of Object.entries(properties)) {
    const type = Array.isArray(schema.type) ? schema.type[0] : schema.type
    if (QUERY_KEYS.test(key) && (!type || type === 'string')) args[key] = input.query
    else if (LIMIT_KEYS.test(key) && (type === 'integer' || type === 'number')) args[key] = 20
  }
  Object.assign(args, input.extra ?? {})
  const missing = (tool.inputSchema?.required ?? []).filter((key) => args[key] === undefined)
  return { args, missing }
}

/* ------------------------------------------------------------------ response normalisation */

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

export function extractPayload(result: McpToolResult): unknown {
  if (result.structuredContent !== undefined && result.structuredContent !== null) return result.structuredContent
  const texts = (result.content ?? []).filter((part) => part.type === 'text' && typeof part.text === 'string').map((part) => part.text as string)
  const parsed: unknown[] = []
  for (const text of texts) {
    try { parsed.push(JSON.parse(text)) } catch { /* plain text part */ }
  }
  return parsed.length === 1 ? parsed[0] : parsed
}

export function resolveDefaultAddressId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null
  const root = payload as Record<string, unknown>
  const data = root.data && typeof root.data === 'object' && !Array.isArray(root.data)
    ? root.data as Record<string, unknown>
    : root
  const resolution = data.resolution && typeof data.resolution === 'object' && !Array.isArray(data.resolution)
    ? data.resolution as Record<string, unknown>
    : null
  const preferred = resolution?.defaultAddressId ?? resolution?.suggestedAddressId
  if (typeof preferred === 'string' && preferred.trim()) return preferred.trim()

  if (!Array.isArray(data.addresses)) return null
  for (const address of data.addresses) {
    if (!address || typeof address !== 'object' || Array.isArray(address)) continue
    const record = address as Record<string, unknown>
    const id = record.id ?? record.addressId ?? record.address_id
    if (typeof id === 'string' && id.trim()) return id.trim()
    if (typeof id === 'number' && Number.isFinite(id)) return String(id)
  }
  return null
}

const NAME_KEYS = ['name', 'dish_name', 'item_name', 'title', 'dishName', 'itemName']
const PRICE_KEYS = ['price', 'final_price', 'finalPrice', 'display_price', 'default_price', 'defaultPrice', 'cost', 'price_in_rupees', 'selling_price']
const RESTAURANT_KEYS = ['restaurant_name', 'restaurantName', 'outlet_name', 'store_name']
const RATING_KEYS = ['rating', 'avg_rating', 'avgRating', 'average_rating', 'avgRatingString']
const TIME_KEYS = ['delivery_time', 'deliveryTime', 'eta', 'sla', 'delivery_minutes', 'sla_minutes', 'etaMinutes']
const ID_KEYS = ['id', 'item_id', 'itemId', 'dish_id', 'dishId', 'menu_item_id']
const IMAGE_KEYS = ['image', 'image_url', 'imageUrl', 'photo']

function pick(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) if (record[key] !== undefined && record[key] !== null && record[key] !== '') return record[key]
  return undefined
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const match = value.replace(/,/g, '').match(/\d+(?:\.\d+)?/)
    if (match) return Number(match[0])
  }
  return null
}

function readVeg(record: Record<string, unknown>): boolean | null {
  for (const key of ['is_veg', 'isVeg', 'veg', 'vegetarian']) {
    const value = record[key]
    if (typeof value === 'boolean') return value
    if (value === 1 || value === '1') return true
    if (value === 0 || value === '0') return false
  }
  for (const key of ['food_type', 'foodType', 'veg_classifier', 'vegClassifier', 'dietary_type', 'type']) {
    const value = record[key]
    if (typeof value !== 'string') continue
    const normalized = value.toLowerCase().replace(/[\s_-]/g, '')
    if (normalized === 'veg' || normalized === 'vegetarian' || normalized === 'vegan') return true
    if (normalized === 'nonveg' || normalized === 'nonvegetarian' || normalized === 'egg') return false
  }
  return null
}

/**
 * Finds dish-like objects anywhere in a tool result: an object with a name and a numeric price.
 * `priceDivisor` converts paise to rupees if the API returns paise (SWIGGY_PRICE_DIVISOR=100).
 */
export function normalizeFoods(payload: unknown, options: { priceDivisor?: number; limit?: number } = {}): LiveItem[] {
  const divisor = options.priceDivisor && options.priceDivisor > 0 ? options.priceDivisor : 1
  const limit = options.limit ?? 60
  const items = new Map<string, LiveItem>()
  let visited = 0

  const walk = (node: unknown, restaurantName: string | null, category: string | null, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 9 || visited > 5000 || items.size >= limit) return
    visited += 1
    if (Array.isArray(node)) {
      for (const child of node) walk(child, restaurantName, category, depth + 1)
      return
    }
    const record = node as Record<string, unknown>
    const name = pick(record, NAME_KEYS)
    const rawPrice = toNumber(pick(record, PRICE_KEYS))
    const nested = record.restaurant && typeof record.restaurant === 'object' ? (record.restaurant as Record<string, unknown>) : null
    const ownRestaurant = (typeof pick(record, RESTAURANT_KEYS) === 'string' ? (pick(record, RESTAURANT_KEYS) as string) : null)
      ?? (nested && typeof nested.name === 'string' ? nested.name : null)
      ?? (typeof record.restaurant === 'string' ? record.restaurant : null)
    const isDish = typeof name === 'string' && name.trim().length > 0 && rawPrice !== null && rawPrice > 0

    if (isDish) {
      const price = Math.round(rawPrice / divisor)
      const restaurant = ownRestaurant ?? restaurantName ?? 'Swiggy restaurant'
      const id = String(pick(record, ID_KEYS) ?? `${restaurant}:${name}`)
      if (price > 0 && !items.has(id)) {
        const image = pick(record, IMAGE_KEYS)
        const rating = toNumber(pick(record, RATING_KEYS)) ?? (nested ? toNumber(nested.rating) : null) ?? 0
        const minutes = toNumber(pick(record, TIME_KEYS)) ?? (nested ? toNumber(pick(nested, TIME_KEYS)) : null) ?? 30
        items.set(id, {
          id,
          name: (name as string).trim(),
          price,
          restaurant,
          rating: Math.min(5, Math.max(0, rating)),
          time: Math.max(1, Math.round(minutes)),
          veg: readVeg(record),
          image: typeof image === 'string' && /^https:\/\//.test(image) ? image : undefined,
          description: typeof record.description === 'string' ? record.description : undefined,
          category: category ?? undefined,
        })
      }
      return
    }

    // A named container with a list of objects is either a restaurant or a menu category.
    const heading = typeof name === 'string' && name.trim() ? name.trim() : null
    const hasList = Object.values(record).some((value) => Array.isArray(value) && value.some((entry) => entry && typeof entry === 'object'))
    const looksLikeRestaurant = ['cuisines', 'cuisine', 'avg_rating', 'avgRating', 'rating', 'delivery_time', 'sla', 'is_open', 'open'].some((key) => key in record)
    const childRestaurant = ownRestaurant ?? (heading && hasList && looksLikeRestaurant ? heading : restaurantName)
    const childCategory = heading && hasList && !looksLikeRestaurant && !ownRestaurant ? heading : category
    for (const value of Object.values(record)) walk(value, childRestaurant, childCategory, depth + 1)
  }

  walk(payload, null, null, 0)
  return [...items.values()]
}
