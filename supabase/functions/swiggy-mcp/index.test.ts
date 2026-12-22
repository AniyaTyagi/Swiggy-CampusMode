import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { resetStore, store } from '../../../src/test/supabaseStub'
import { mockServer } from '../../../src/test/mockSwiggy'
import type { McpTool } from '../_shared/swiggyMcp'

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => 200 - i)))
const baseEnv: Record<string, string> = {
  SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  SWIGGY_TOKEN_KEY: KEY, SWIGGY_REDIRECT_URI: 'http://localhost:5173/', SWIGGY_MCP_URL: 'https://mcp.swiggy.test/food',
}
let env: Record<string, string> = {}
let handler: (request: Request) => Promise<Response>
let mock: ReturnType<typeof mockServer>

const searchTool: McpTool = {
  name: 'search_menu', description: 'Search dishes and restaurants',
  inputSchema: { type: 'object', properties: { query: { type: 'string' }, address_id: { type: 'string' } }, required: ['query', 'address_id'] },
}
const getAddressesTool: McpTool = { name: 'get_addresses', description: 'List saved delivery addresses', inputSchema: { type: 'object', properties: {} } }
const camelCaseSearchTool: McpTool = {
  name: 'search_menu', description: 'Search dishes and restaurants',
  inputSchema: { type: 'object', properties: { query: { type: 'string' }, addressId: { type: 'string' } }, required: ['query', 'addressId'] },
}
const menuPayload = { structuredContent: { restaurants: [{ name: 'Bombay Bites', avg_rating: 4.4, menu: [{ name: 'Classics', items: [{ id: 'i1', name: 'Vada Pav', price: 59, is_veg: true }] }] }] } }
const addressPayload = { structuredContent: { addresses: [{ id: 'addr-default', addressCategory: 'Home' }], resolution: { defaultAddressId: 'addr-default' } } }
const tools: McpTool[] = [{ name: 'add_to_cart', description: 'Add to cart' }, { name: 'place_order', description: 'Place order' }, getAddressesTool, searchTool]

const call = (body: unknown, authorization: string | null = 'Bearer user-a') =>
  handler(new Request('https://fn.test/swiggy-mcp', { method: 'POST', headers: authorization ? { Authorization: authorization } : {}, body: JSON.stringify(body) }))
const json = async (response: Response) => response.json() as Promise<Record<string, unknown>>

function setup(options: Parameters<typeof mockServer>[0] = {}) {
  mock = mockServer({ tools, callResult: menuPayload, addressResult: addressPayload, ...options })
  globalThis.fetch = mock.fetchImpl
}

/** Runs connect + callback for a user and returns the stored connection. */
async function connect(user = 'Bearer user-a') {
  const started = await json(await call({ action: 'connect' }, user))
  const state = new URL(started.authorizationUrl as string).searchParams.get('state')
  const done = await call({ action: 'callback', code: 'code-1', state }, user)
  expect(done.status).toBe(200)
}

beforeAll(async () => {
  ;(globalThis as unknown as { Deno: unknown }).Deno = {
    env: { get: (key: string) => env[key] },
    serve: (fn: typeof handler) => { handler = fn },
  }
  await import('./index')
})

beforeEach(() => {
  resetStore()
  env = { ...baseEnv }
  setup()
})

describe('swiggy-mcp edge function', () => {
  it('requires a valid signed-in user', async () => {
    expect((await call({ action: 'status' }, null)).status).toBe(401)
    expect((await call({ action: 'status' }, 'Bearer nobody')).status).toBe(401)
    expect((await handler(new Request('https://fn.test', { method: 'GET' }))).status).toBe(405)
    expect((await handler(new Request('https://fn.test', { method: 'POST', headers: { Authorization: 'Bearer user-a' }, body: 'not json' }))).status).toBe(400)
    expect((await call({ action: 'wat' })).status).toBe(400)
  })

  it('reports disabled when the server has no token key or redirect uri', async () => {
    delete env.SWIGGY_TOKEN_KEY
    expect(await json(await call({ action: 'status' }))).toEqual({ enabled: false, connected: false })
    expect((await call({ action: 'connect' })).status).toBe(503)
    expect((await call({ action: 'recommend', query: 'x' })).status).toBe(503)
  })

  it('connect → callback stores ENCRYPTED tokens and marks the user connected', async () => {
    expect(await json(await call({ action: 'status' }))).toEqual({ enabled: true, connected: false })
    const started = await json(await call({ action: 'connect' }))
    const url = new URL(started.authorizationUrl as string)
    expect(url.origin + url.pathname).toBe('https://auth.swiggy.test/authorize')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('client_id')).toBe('client-123')
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/')
    const stored = JSON.stringify(store.tables.swiggy_oauth_sessions)
    expect(stored).not.toContain(url.searchParams.get('code_challenge')!)
    const verifierLeak = JSON.stringify(store.tables.swiggy_oauth_sessions[0].code_verifier_enc)
    expect(verifierLeak.length).toBeGreaterThan(40)

    const state = url.searchParams.get('state')
    expect((await call({ action: 'callback', code: 'code-1', state })).status).toBe(200)
    const tokenCall = mock.calls.find((entry) => entry.url.endsWith('/token'))!
    expect(new URLSearchParams(tokenCall.body!).get('code_verifier')!.length).toBeGreaterThanOrEqual(43)
    const row = JSON.stringify(store.tables.swiggy_connections)
    expect(row).not.toContain('at-authorization_code')
    expect(row).not.toContain('rt-1')
    expect(store.tables.swiggy_connections).toHaveLength(1)
    expect(await json(await call({ action: 'status' }))).toEqual({ enabled: true, connected: true })
  })

  it('treats the OAuth state as single use and bound to the user who started it', async () => {
    const started = await json(await call({ action: 'connect' }))
    const state = new URL(started.authorizationUrl as string).searchParams.get('state')
    expect((await call({ action: 'callback', code: 'c', state }, 'Bearer user-b')).status).toBe(400)
    // user-b's attempt must not have been able to use it, and user-a can still not reuse it after failure of the first valid use
    expect((await call({ action: 'callback', code: 'c', state })).status).toBe(400) // deleted by the earlier attempt
    expect((await call({ action: 'callback', code: '', state: '' })).status).toBe(400)
    expect(store.tables.swiggy_connections).toHaveLength(0)
  })

  it('rejects an expired sign-in session', async () => {
    const started = await json(await call({ action: 'connect' }))
    const state = new URL(started.authorizationUrl as string).searchParams.get('state')
    store.tables.swiggy_oauth_sessions[0].created_at = new Date(Date.now() - 11 * 60 * 1000).toISOString()
    expect((await call({ action: 'callback', code: 'c', state })).status).toBe(400)
  })

  it('does not search before the user has connected', async () => {
    expect((await call({ action: 'recommend', query: 'paneer' })).status).toBe(409)
    expect((await call({ action: 'tools' })).status).toBe(409)
  })

  it('asks for setup instead of guessing required inputs', async () => {
    setup({ tools: [searchTool] })
    await connect()
    const response = await call({ action: 'recommend', query: 'paneer' })
    expect(response.status).toBe(501)
    expect(await json(response)).toMatchObject({ error: 'setup_required' })
    expect(mock.calls.filter((entry) => entry.body?.includes('"tools/call"'))).toHaveLength(0)
  })

  it('loads the default Swiggy address before searching when addressId is required', async () => {
    setup({ tools: [getAddressesTool, camelCaseSearchTool] })
    await connect()
    const response = await call({ action: 'recommend', query: 'vada pav' })
    expect(response.status).toBe(200)
    const toolCalls = mock.calls.filter((entry) => entry.body?.includes('"tools/call"')).map((entry) => JSON.parse(entry.body!).params)
    expect(toolCalls).toEqual([
      { name: 'get_addresses', arguments: {} },
      { name: 'search_menu', arguments: { query: 'vada pav', addressId: 'addr-default' } },
    ])
  })

  it('returns a clear setup message when no saved Swiggy address exists', async () => {
    setup({ tools: [getAddressesTool, camelCaseSearchTool], addressResult: { structuredContent: { addresses: [], resolution: {} } } })
    await connect()
    const response = await call({ action: 'recommend', query: 'vada pav' })
    expect(response.status).toBe(501)
    expect(await json(response)).toMatchObject({ error: 'setup_required', detail: expect.stringContaining('No saved Swiggy delivery address') })
    expect(mock.calls.some((entry) => entry.body?.includes('"name":"search_menu"'))).toBe(false)
  })

  it('returns normalised dishes and only ever calls the search tool (read-only)', async () => {
    env.SWIGGY_EXTRA_ARGS = JSON.stringify({ address_id: 'addr-1' })
    await connect()
    const response = await call({ action: 'recommend', query: 'vada pav' })
    expect(response.status).toBe(200)
    const body = await json(response)
    expect(body.attribution).toBe('Powered by Swiggy')
    expect(body.items).toEqual([expect.objectContaining({ id: 'i1', name: 'Vada Pav', price: 59, restaurant: 'Bombay Bites', veg: true })])
    const toolCalls = mock.calls.filter((entry) => entry.body?.includes('"tools/call"')).map((entry) => JSON.parse(entry.body!).params)
    expect(toolCalls).toEqual([{ name: 'search_menu', arguments: { query: 'vada pav', address_id: 'addr-1' } }])
    expect(JSON.stringify(mock.calls)).not.toMatch(/add_to_cart.*arguments|place_order.*arguments/)
  })

  it('lists tool names so the operator can configure overrides', async () => {
    await connect()
    const body = await json(await call({ action: 'tools' }))
    expect((body.tools as { name: string }[]).map((tool) => tool.name)).toEqual(['add_to_cart', 'place_order', 'get_addresses', 'search_menu'])
  })

  it('applies the shared rate limit and reports Swiggy-side tool errors', async () => {
    env.SWIGGY_EXTRA_ARGS = JSON.stringify({ address_id: 'a' })
    await connect()
    store.rateLimitOk = false
    expect((await call({ action: 'recommend', query: 'x' })).status).toBe(429)
    store.rateLimitOk = true
    setup({ tools, callResult: { isError: true, content: [{ type: 'text', text: 'Address not serviceable' }] } })
    const response = await call({ action: 'recommend', query: 'x' })
    expect(response.status).toBe(502)
    expect(await json(response)).toMatchObject({ error: 'swiggy_error', detail: 'Address not serviceable' })
  })

  it('refreshes an expiring access token and stores the new one encrypted', async () => {
    env.SWIGGY_EXTRA_ARGS = JSON.stringify({ address_id: 'a' })
    await connect()
    const before = store.tables.swiggy_connections[0].access_token_enc
    store.tables.swiggy_connections[0].expires_at = new Date(Date.now() + 5_000).toISOString()
    expect((await call({ action: 'recommend', query: 'x' })).status).toBe(200)
    expect(store.tables.swiggy_connections[0].access_token_enc).not.toBe(before)
    expect(JSON.stringify(store.tables.swiggy_connections)).not.toContain('at-refresh_token')
    expect(mock.calls.some((entry) => entry.url.endsWith('/token') && entry.body?.includes('grant_type=refresh_token'))).toBe(true)
    const searches = mock.calls.filter((entry) => entry.url.endsWith('/food') && entry.headers.authorization === 'Bearer at-refresh_token')
    expect(searches.length).toBeGreaterThan(0)
  })

  it('forces a reconnect when the token expired and cannot be refreshed, or Swiggy says 401', async () => {
    await connect()
    delete store.tables.swiggy_connections[0].refresh_token_enc
    store.tables.swiggy_connections[0].refresh_token_enc = null
    store.tables.swiggy_connections[0].expires_at = new Date(Date.now() - 1000).toISOString()
    const expired = await call({ action: 'recommend', query: 'x' })
    expect(expired.status).toBe(401)
    expect(store.tables.swiggy_connections).toHaveLength(0)

    await connect()
    setup({ status: 401 })
    expect((await call({ action: 'recommend', query: 'x' })).status).toBe(401)
    expect(store.tables.swiggy_connections).toHaveLength(0)
  })

  it('keeps each user\'s connection private and disconnect deletes it', async () => {
    await connect('Bearer user-a')
    expect(await json(await call({ action: 'status' }, 'Bearer user-b'))).toEqual({ enabled: true, connected: false })
    expect((await call({ action: 'recommend', query: 'x' }, 'Bearer user-b')).status).toBe(409)
    expect(await json(await call({ action: 'disconnect' }))).toEqual({ connected: false })
    expect(store.tables.swiggy_connections).toHaveLength(0)
  })

  it('reports a clear error when no search tool exists or the config is invalid', async () => {
    setup({ tools: [{ name: 'place_order', description: 'Place order' }], callResult: menuPayload })
    await connect()
    expect((await call({ action: 'recommend', query: 'x' })).status).toBe(501)
    setup({ tools, callResult: menuPayload })
    env.SWIGGY_EXTRA_ARGS = '{not json'
    expect((await json(await call({ action: 'recommend', query: 'x' }))).error).toBe('setup_required')
  })
})
