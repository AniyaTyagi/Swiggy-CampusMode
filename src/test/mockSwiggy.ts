import type { McpTool } from '../../supabase/functions/_shared/swiggyMcp'

export const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) } })

export type Call = { url: string; method: string; headers: Record<string, string>; body: string | null }

/** A stand-in for mcp.swiggy.com: OAuth endpoints + an MCP server. */
export function mockServer(options: { sse?: boolean; status?: number; tools?: McpTool[]; pages?: McpTool[][]; callResult?: unknown; addressResult?: unknown } = {}) {
  const calls: Call[] = []
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]))
    const body = typeof init?.body === 'string' ? init.body : null
    calls.push({ url, method: init?.method ?? 'GET', headers, body })
    if (url.endsWith('/.well-known/oauth-protected-resource/food')) return json({ authorization_servers: ['https://auth.swiggy.test'] })
    if (url === 'https://auth.swiggy.test/.well-known/oauth-authorization-server') {
      return json({ issuer: 'https://auth.swiggy.test', authorization_endpoint: 'https://auth.swiggy.test/authorize', token_endpoint: 'https://auth.swiggy.test/token', registration_endpoint: 'https://auth.swiggy.test/register', code_challenge_methods_supported: ['S256'] })
    }
    if (url === 'https://auth.swiggy.test/register') return json({ client_id: 'client-123' }, { status: 201 })
    if (url === 'https://auth.swiggy.test/token') {
      const form = new URLSearchParams(body ?? '')
      return json({ access_token: `at-${form.get('grant_type')}`, refresh_token: form.get('grant_type') === 'authorization_code' ? 'rt-1' : undefined, expires_in: 600 })
    }
    if (url === 'https://mcp.swiggy.test/food') {
      if (options.status) return new Response('nope', { status: options.status })
      const message = JSON.parse(body ?? '{}')
      if (message.method === 'notifications/initialized') return new Response(null, { status: 202 })
      let result: unknown
      if (message.method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'mock' } }
      else if (message.method === 'tools/list') {
        const pages = options.pages
        const index = message.params?.cursor ? Number(message.params.cursor) : 0
        result = pages ? { tools: pages[index], nextCursor: index + 1 < pages.length ? String(index + 1) : undefined } : { tools: options.tools ?? [] }
      } else if (message.method === 'tools/call') {
        result = message.params?.name === 'get_addresses' && options.addressResult !== undefined
          ? options.addressResult
          : options.callResult ?? { content: [{ type: 'text', text: '{}' }] }
      }
      else return json({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: 'Method not found' } })
      const envelope = { jsonrpc: '2.0', id: message.id, result }
      const extra = { 'Mcp-Session-Id': 'session-9' }
      if (options.sse) return new Response(`: keep-alive\n\nevent: message\ndata: ${JSON.stringify(envelope)}\n\n`, { headers: { 'Content-Type': 'text/event-stream', ...extra } })
      return json(envelope, { headers: extra })
    }
    return new Response('not found', { status: 404 })
  }) as typeof fetch
  return { fetchImpl, calls }
}

