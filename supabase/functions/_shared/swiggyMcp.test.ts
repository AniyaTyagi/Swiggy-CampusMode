import { describe, expect, it } from 'vitest'
import {
  McpClient, McpError, base64url, buildAuthorizationUrl, buildToolArgs, createPkcePair, decryptSecret, discoverOAuth,
  encryptSecret, exchangeCode, extractPayload, normalizeFoods, pickSearchTool, refreshAccessToken, registerClient, resolveDefaultAddressId,
  type McpTool, type OAuthMetadata,
} from './swiggyMcp'
import { json, mockServer } from '../../../src/test/mockSwiggy'

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)))
const searchTool: McpTool = {
  name: 'search_menu',
  description: 'Search dishes and restaurants',
  inputSchema: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'integer' }, address_id: { type: 'string' } }, required: ['query', 'address_id'] },
}

describe('crypto', () => {
  it('round-trips a secret and never stores it in plain text', async () => {
    const blob = await encryptSecret('super-secret-token', KEY)
    expect(blob).not.toContain('super-secret-token')
    expect(await decryptSecret(blob, KEY)).toBe('super-secret-token')
    expect(await encryptSecret('super-secret-token', KEY)).not.toBe(blob) // random IV
  })

  it('rejects a wrong key, tampering and a bad key length', async () => {
    const blob = await encryptSecret('x', KEY)
    const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)))
    await expect(decryptSecret(blob, other)).rejects.toThrow()
    const tampered = `${blob.slice(0, -2)}${blob.endsWith('AA') ? 'BB' : 'AA'}`
    await expect(decryptSecret(tampered, KEY)).rejects.toThrow()
    await expect(encryptSecret('x', btoa('short'))).rejects.toThrow(/32 random bytes/)
    await expect(decryptSecret('abc', KEY)).rejects.toThrow()
  })

  it('creates a valid S256 PKCE pair', async () => {
    const { verifier, challenge } = await createPkcePair()
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
    expect(challenge).toBe(base64url(digest))
    expect(verifier.length).toBeGreaterThanOrEqual(43)
    expect((await createPkcePair()).verifier).not.toBe(verifier)
  })
})

describe('OAuth', () => {
  it('discovers metadata through the protected-resource document', async () => {
    const { fetchImpl } = mockServer()
    const meta = await discoverOAuth('https://mcp.swiggy.test/food', fetchImpl)
    expect(meta.authorization_endpoint).toBe('https://auth.swiggy.test/authorize')
    expect(meta.registration_endpoint).toBe('https://auth.swiggy.test/register')
  })

  it('refuses insecure endpoints and servers without S256', async () => {
    const insecure = (async (url: string) => String(url).includes('oauth-authorization-server')
      ? json({ authorization_endpoint: 'http://evil.test/a', token_endpoint: 'https://x.test/t' }) : new Response('', { status: 404 })) as unknown as typeof fetch
    await expect(discoverOAuth('https://mcp.swiggy.test/food', insecure)).rejects.toThrow(/https/)
    const noPkce = (async (url: string) => String(url).includes('oauth-authorization-server')
      ? json({ authorization_endpoint: 'https://a.test/a', token_endpoint: 'https://a.test/t', code_challenge_methods_supported: ['plain'] }) : new Response('', { status: 404 })) as unknown as typeof fetch
    await expect(discoverOAuth('https://mcp.swiggy.test/food', noPkce)).rejects.toThrow(/PKCE/)
    const nothing = (async () => new Response('', { status: 404 })) as unknown as typeof fetch
    await expect(discoverOAuth('https://mcp.swiggy.test/food', nothing)).rejects.toThrow(/discover/)
  })

  it('allows http only on localhost (development)', async () => {
    const local = (async (url: string) => String(url).includes('oauth-authorization-server')
      ? json({ authorization_endpoint: 'http://localhost:9000/a', token_endpoint: 'http://localhost:9000/t' }) : new Response('', { status: 404 })) as unknown as typeof fetch
    await expect(discoverOAuth('http://localhost:9000/food', local)).resolves.toMatchObject({ token_endpoint: 'http://localhost:9000/t' })
  })

  it('registers a public client and reports refusals', async () => {
    const { fetchImpl, calls } = mockServer()
    const meta = await discoverOAuth('https://mcp.swiggy.test/food', fetchImpl)
    const client = await registerClient(meta, 'http://localhost:5173/', 'KuchKhaaye', fetchImpl)
    expect(client.client_id).toBe('client-123')
    const registration = JSON.parse(calls.find((call) => call.url.endsWith('/register'))!.body!)
    expect(registration).toMatchObject({ redirect_uris: ['http://localhost:5173/'], token_endpoint_auth_method: 'none' })
    const refusing = (async () => new Response('', { status: 400 })) as unknown as typeof fetch
    await expect(registerClient(meta, 'https://x.test/', 'n', refusing)).rejects.toThrow(/allow-listed/)
    await expect(registerClient({ ...meta, registration_endpoint: undefined }, 'https://x.test/', 'n', fetchImpl)).rejects.toThrow(/SWIGGY_CLIENT_ID/)
  })

  it('builds an authorization URL with PKCE, state and resource', () => {
    const meta: OAuthMetadata = { authorization_endpoint: 'https://auth.swiggy.test/authorize', token_endpoint: 'https://auth.swiggy.test/token' }
    const url = new URL(buildAuthorizationUrl(meta, { clientId: 'c', redirectUri: 'http://localhost:5173/', state: 's1', challenge: 'ch', resource: 'https://mcp.swiggy.test/food' }))
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ response_type: 'code', client_id: 'c', state: 's1', code_challenge: 'ch', code_challenge_method: 'S256', resource: 'https://mcp.swiggy.test/food' })
  })

  it('exchanges a code and refreshes while keeping the refresh token', async () => {
    const { fetchImpl, calls } = mockServer()
    const meta = await discoverOAuth('https://mcp.swiggy.test/food', fetchImpl)
    const before = Date.now()
    const tokens = await exchangeCode(meta, { clientId: 'c', code: 'code-1', verifier: 'v', redirectUri: 'http://localhost:5173/', resource: 'https://mcp.swiggy.test/food' }, fetchImpl)
    expect(tokens).toMatchObject({ access_token: 'at-authorization_code', refresh_token: 'rt-1' })
    expect(tokens.expires_at).toBeGreaterThanOrEqual(before + 600_000 - 1000)
    const form = new URLSearchParams(calls.filter((call) => call.url.endsWith('/token'))[0].body!)
    expect(form.get('code_verifier')).toBe('v')
    const refreshed = await refreshAccessToken(meta, { clientId: 'c', refreshToken: 'rt-1', resource: 'https://mcp.swiggy.test/food' }, fetchImpl)
    expect(refreshed).toMatchObject({ access_token: 'at-refresh_token', refresh_token: 'rt-1' })
    const rejecting = (async () => new Response('', { status: 400 })) as unknown as typeof fetch
    await expect(exchangeCode(meta, { clientId: 'c', code: 'x', verifier: 'v', redirectUri: 'r', resource: 'r' }, rejecting)).rejects.toThrow(/rejected/)
  })
})

describe('McpClient', () => {
  it('initializes, announces it, sends the bearer token and keeps the session id', async () => {
    const { fetchImpl, calls } = mockServer({ tools: [searchTool] })
    const client = new McpClient('https://mcp.swiggy.test/food', 'tok', fetchImpl)
    const tools = await client.listTools()
    expect(tools.map((tool) => tool.name)).toEqual(['search_menu'])
    const rpc = calls.filter((call) => call.url === 'https://mcp.swiggy.test/food')
    expect(rpc.map((call) => JSON.parse(call.body!).method)).toEqual(['initialize', 'notifications/initialized', 'tools/list'])
    expect(rpc[0].headers.authorization).toBe('Bearer tok')
    expect(rpc[0].headers['mcp-session-id']).toBeUndefined()
    expect(rpc[2].headers['mcp-session-id']).toBe('session-9')
    await client.listTools()
    expect(calls.filter((call) => call.body?.includes('"initialize"')).length).toBe(1)
  })

  describe('resolveDefaultAddressId', () => {
    it('prefers Swiggy’s resolved default and falls back to the first saved address', () => {
      expect(resolveDefaultAddressId({
        addresses: [{ id: 'address-1' }],
        resolution: { defaultAddressId: 'default-address' },
      })).toBe('default-address')
      expect(resolveDefaultAddressId({ data: { addresses: [{ addressId: 'address-2' }] } })).toBe('address-2')
      expect(resolveDefaultAddressId({ addresses: [], resolution: {} })).toBeNull()
      expect(resolveDefaultAddressId(null)).toBeNull()
    })
  })

  it('reads Server-Sent-Event responses', async () => {
    const { fetchImpl } = mockServer({ sse: true, tools: [searchTool] })
    expect((await new McpClient('https://mcp.swiggy.test/food', 't', fetchImpl).listTools())[0].name).toBe('search_menu')
  })

  it('follows tools/list pagination', async () => {
    const pages = [[{ name: 'a' }], [{ name: 'b' }], [{ name: 'c' }]]
    const { fetchImpl } = mockServer({ pages })
    expect((await new McpClient('https://mcp.swiggy.test/food', 't', fetchImpl).listTools()).map((tool) => tool.name)).toEqual(['a', 'b', 'c'])
  })

  it('calls a tool and returns its result', async () => {
    const { fetchImpl, calls } = mockServer({ callResult: { structuredContent: { ok: true } } })
    const result = await new McpClient('https://mcp.swiggy.test/food', 't', fetchImpl).callTool('search_menu', { query: 'paneer' })
    expect(result.structuredContent).toEqual({ ok: true })
    expect(JSON.parse(calls.at(-1)!.body!).params).toEqual({ name: 'search_menu', arguments: { query: 'paneer' } })
  })

  it('maps HTTP and JSON-RPC failures to clear errors', async () => {
    for (const [status, code] of [[401, 'unauthorized'], [403, 'unauthorized'], [429, 'rate_limited'], [500, 'http_error']] as const) {
      const { fetchImpl } = mockServer({ status })
      await expect(new McpClient('https://mcp.swiggy.test/food', 't', fetchImpl).listTools()).rejects.toMatchObject({ code })
    }
    const { fetchImpl } = mockServer()
    const client = new McpClient('https://mcp.swiggy.test/food', 't', fetchImpl)
    await client.initialize()
    await expect((client as unknown as { rpc: (m: string) => Promise<unknown> }).rpc('nope/nope')).rejects.toBeInstanceOf(McpError)
  })

  it('times out slow servers', async () => {
    const slow = ((_: unknown, init?: RequestInit) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch
    await expect(new McpClient('https://mcp.swiggy.test/food', 't', slow, 30).listTools()).rejects.toThrow()
  })
})

describe('tool discovery and arguments', () => {
  const tools: McpTool[] = [
    { name: 'get_addresses', description: 'List saved addresses' },
    { name: 'add_to_cart', description: 'Add an item to the cart' },
    { name: 'place_order', description: 'Search is not supported. Places the order' },
    { name: 'search_restaurants', description: 'Search restaurants and dishes' },
    { name: 'track_order', description: 'Track an order' },
  ]

  it('picks the search tool and never a cart or order tool', () => {
    expect(pickSearchTool(tools)?.name).toBe('search_restaurants')
    expect(pickSearchTool(tools.filter((tool) => tool.name !== 'search_restaurants'))).toBeNull()
    expect(pickSearchTool([{ name: 'place_order', description: 'search' }])).toBeNull()
  })

  it('honours an explicit override and reports an unknown one', () => {
    expect(pickSearchTool(tools, 'get_addresses')?.name).toBe('get_addresses')
    expect(pickSearchTool(tools, 'does_not_exist')).toBeNull()
  })

  it('fills query and limit, merges fixed arguments and reports what is missing', () => {
    const first = buildToolArgs(searchTool, { query: 'paneer roll' })
    expect(first.args).toEqual({ query: 'paneer roll', limit: 20 })
    expect(first.missing).toEqual(['address_id'])
    const second = buildToolArgs(searchTool, { query: 'paneer', extra: { address_id: 'a-1' } })
    expect(second.args).toMatchObject({ query: 'paneer', address_id: 'a-1' })
    expect(second.missing).toEqual([])
    expect(buildToolArgs({ name: 'x' }, { query: 'q' })).toEqual({ args: {}, missing: [] })
  })
})

describe('normalizeFoods', () => {
  it('reads restaurants that contain menu categories', () => {
    const payload = {
      restaurants: [{
        name: 'Bombay Bites', avg_rating: '4.4', delivery_time: '28 mins',
        menu: [{ name: 'Mumbai classics', items: [
          { id: 'i1', name: 'Vada Pav', price: 59, is_veg: true },
          { id: 'i2', name: 'Keema Pav', price: 149, veg_classifier: 'NON_VEG' },
        ] }],
      }],
    }
    const items = normalizeFoods(payload)
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ id: 'i1', name: 'Vada Pav', price: 59, restaurant: 'Bombay Bites', veg: true, category: 'Mumbai classics' })
    expect(items[1]).toMatchObject({ veg: false, price: 149 })
    expect(items[0].rating).toBe(0) // restaurant rating is only used when nested under the dish
  })

  it('reads flat dish lists with restaurant fields and paise prices', () => {
    const items = normalizeFoods({ dishes: [{ dish_name: 'Cold Coffee', final_price: 9900, restaurant_name: 'Cafe', rating: 4.5, eta: 22, food_type: 'veg' }] }, { priceDivisor: 100 })
    expect(items).toEqual([{ id: 'Cafe:Cold Coffee', name: 'Cold Coffee', price: 99, restaurant: 'Cafe', rating: 4.5, time: 22, veg: true, image: undefined, description: undefined, category: undefined }])
  })

  it('uses a nested restaurant object, keeps unknown veg as null and drops unusable rows', () => {
    const items = normalizeFoods([
      { name: 'Mystery', price: '₹1,250', restaurant: { name: 'R', rating: 4.1, delivery_time: 35 }, image_url: 'http://insecure.test/a.jpg' },
      { name: 'Free sample', price: 0 },
      { name: 'No price' },
      { price: 50 },
    ])
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ price: 1250, restaurant: 'R', rating: 4.1, time: 35, veg: null, image: undefined })
  })

  it('deduplicates, clamps ratings and honours the limit', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ id: `d${i % 80}`, name: `Dish ${i}`, price: 50 + i, rating: 9 }))
    const items = normalizeFoods(rows, { limit: 30 })
    expect(items).toHaveLength(30)
    expect(new Set(items.map((item) => item.id)).size).toBe(30)
    expect(items.every((item) => item.rating === 5)).toBe(true)
  })

  it('survives garbage and very deep input', () => {
    expect(normalizeFoods(null)).toEqual([])
    expect(normalizeFoods('text')).toEqual([])
    let deep: Record<string, unknown> = { name: 'Deep', price: 10 }
    for (let i = 0; i < 50; i += 1) deep = { child: deep }
    expect(normalizeFoods(deep)).toEqual([])
  })

  it('extracts structured content, JSON text and plain text', () => {
    expect(extractPayload({ structuredContent: { a: 1 } })).toEqual({ a: 1 })
    expect(extractPayload({ content: [{ type: 'text', text: '{"b":2}' }] })).toEqual({ b: 2 })
    expect(extractPayload({ content: [{ type: 'text', text: 'hello' }] })).toEqual([])
  })
})
