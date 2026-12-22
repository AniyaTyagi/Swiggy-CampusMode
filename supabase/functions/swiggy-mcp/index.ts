import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  DEFAULT_SWIGGY_FOOD_URL, McpClient, McpError, buildAuthorizationUrl, buildToolArgs, createPkcePair, decryptSecret, discoverOAuth,
  encryptSecret, exchangeCode, extractPayload, normalizeFoods, pickSearchTool, randomToken, refreshAccessToken, registerClient, resolveDefaultAddressId,
} from '../_shared/swiggyMcp.ts'

/**
 * Optional, READ-ONLY bridge to the Swiggy Food MCP server.
 *  - Swiggy tokens live only in the database (encrypted) and in this function; the browser never sees them.
 *  - It only reads saved addresses and calls the discovered search tool. It never adds to a cart, places or cancels an order.
 *  - Needs Swiggy-approved redirect URIs (http://localhost is allowed for development).
 * Actions: status | connect | callback | disconnect | tools | recommend
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: corsHeaders })
const SESSION_MAX_AGE_MS = 10 * 60 * 1000

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return reply({ error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization) return reply({ error: 'Authentication required' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const tokenKey = Deno.env.get('SWIGGY_TOKEN_KEY')
  const redirectUri = Deno.env.get('SWIGGY_REDIRECT_URI')
  const serverUrl = Deno.env.get('SWIGGY_MCP_URL') ?? DEFAULT_SWIGGY_FOOD_URL
  if (!url || !anonKey || !serviceKey) return reply({ error: 'Service is not configured.' }, 503)

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
  const { data: { user }, error: authError } = await userClient.auth.getUser()
  if (authError || !user) return reply({ error: 'Authentication required' }, 401)

  let input: { action?: unknown; code?: unknown; state?: unknown; query?: unknown }
  try {
    input = await request.json()
  } catch {
    return reply({ error: 'Invalid request body.' }, 400)
  }
  const action = typeof input.action === 'string' ? input.action : ''
  const enabled = Boolean(tokenKey && redirectUri)
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  if (action === 'status') {
    if (!enabled) return reply({ enabled: false, connected: false })
    const { data } = await admin.from('swiggy_connections').select('expires_at').eq('user_id', user.id).maybeSingle()
    return reply({ enabled: true, connected: Boolean(data) })
  }
  if (!enabled || !tokenKey || !redirectUri) return reply({ error: 'Swiggy connection is not enabled on this server.' }, 503)

  try {
    if (action === 'connect') {
      await admin.from('swiggy_oauth_sessions').delete().lt('created_at', new Date(Date.now() - SESSION_MAX_AGE_MS).toISOString())
      const metadata = await discoverOAuth(serverUrl)
      const fixedClientId = Deno.env.get('SWIGGY_CLIENT_ID')
      const client = fixedClientId
        ? { client_id: fixedClientId, client_secret: Deno.env.get('SWIGGY_CLIENT_SECRET') ?? undefined }
        : await registerClient(metadata, redirectUri, 'KuchKhaaye Campus Mode')
      const { verifier, challenge } = await createPkcePair()
      const state = randomToken(24)
      const { error } = await admin.from('swiggy_oauth_sessions').insert({
        state, user_id: user.id, code_verifier_enc: await encryptSecret(verifier, tokenKey), client_id: client.client_id,
        client_secret_enc: client.client_secret ? await encryptSecret(client.client_secret, tokenKey) : null, redirect_uri: redirectUri,
      })
      if (error) return reply({ error: 'Could not start the Swiggy connection.' }, 500)
      return reply({ authorizationUrl: buildAuthorizationUrl(metadata, { clientId: client.client_id, redirectUri, state, challenge, resource: serverUrl }) })
    }

    if (action === 'callback') {
      const code = typeof input.code === 'string' ? input.code.slice(0, 2048) : ''
      const state = typeof input.state === 'string' ? input.state.slice(0, 256) : ''
      if (!code || !state) return reply({ error: 'Missing code or state.' }, 400)
      const { data: session } = await admin.from('swiggy_oauth_sessions').select('*').eq('state', state).eq('user_id', user.id).maybeSingle()
      // The state is single use, whatever happens next.
      await admin.from('swiggy_oauth_sessions').delete().eq('state', state)
      if (!session || Date.now() - new Date(session.created_at).getTime() > SESSION_MAX_AGE_MS) return reply({ error: 'This sign-in link expired. Please connect again.' }, 400)
      const metadata = await discoverOAuth(serverUrl)
      const clientSecret = session.client_secret_enc ? await decryptSecret(session.client_secret_enc, tokenKey) : undefined
      const tokens = await exchangeCode(metadata, {
        clientId: session.client_id, clientSecret, code, verifier: await decryptSecret(session.code_verifier_enc, tokenKey),
        redirectUri: session.redirect_uri, resource: serverUrl,
      })
      const { error } = await admin.from('swiggy_connections').upsert({
        user_id: user.id, client_id: session.client_id, client_secret_enc: session.client_secret_enc,
        access_token_enc: await encryptSecret(tokens.access_token, tokenKey),
        refresh_token_enc: tokens.refresh_token ? await encryptSecret(tokens.refresh_token, tokenKey) : null,
        expires_at: new Date(tokens.expires_at).toISOString(), updated_at: new Date().toISOString(),
      })
      if (error) return reply({ error: 'Could not save the Swiggy connection.' }, 500)
      return reply({ connected: true })
    }

    if (action === 'disconnect') {
      await admin.from('swiggy_connections').delete().eq('user_id', user.id)
      return reply({ connected: false })
    }

    if (action === 'tools' || action === 'recommend') {
      const { data: connection } = await admin.from('swiggy_connections').select('*').eq('user_id', user.id).maybeSingle()
      if (!connection) return reply({ error: 'not_connected' }, 409)

      if (action === 'recommend') {
        const { data: withinRateLimit, error: rateLimitError } = await userClient.rpc('consume_recommendation_request')
        if (rateLimitError) return reply({ error: 'Service is temporarily unavailable.' }, 503)
        if (!withinRateLimit) return reply({ error: 'Too many requests. Please try again in a minute.' }, 429)
      }

      let accessToken = await decryptSecret(connection.access_token_enc, tokenKey)
      if (new Date(connection.expires_at).getTime() - Date.now() < 60_000) {
        if (!connection.refresh_token_enc) {
          await admin.from('swiggy_connections').delete().eq('user_id', user.id)
          return reply({ error: 'reconnect' }, 401)
        }
        const refreshed = await refreshAccessToken(await discoverOAuth(serverUrl), {
          clientId: connection.client_id,
          clientSecret: connection.client_secret_enc ? await decryptSecret(connection.client_secret_enc, tokenKey) : undefined,
          refreshToken: await decryptSecret(connection.refresh_token_enc, tokenKey), resource: serverUrl,
        })
        accessToken = refreshed.access_token
        await admin.from('swiggy_connections').update({
          access_token_enc: await encryptSecret(refreshed.access_token, tokenKey),
          refresh_token_enc: refreshed.refresh_token ? await encryptSecret(refreshed.refresh_token, tokenKey) : connection.refresh_token_enc,
          expires_at: new Date(refreshed.expires_at).toISOString(), updated_at: new Date().toISOString(),
        }).eq('user_id', user.id)
      }

      const mcp = new McpClient(serverUrl, accessToken)
      const tools = await mcp.listTools()
      if (action === 'tools') {
        return reply({ tools: tools.map((tool) => ({ name: tool.name, description: tool.description?.slice(0, 300), required: tool.inputSchema?.required ?? [] })) })
      }

      const query = typeof input.query === 'string' ? input.query.trim().slice(0, 200) : ''
      const tool = pickSearchTool(tools, Deno.env.get('SWIGGY_TOOL_SEARCH'))
      if (!tool) return reply({ error: 'setup_required', detail: 'No search tool found. Set SWIGGY_TOOL_SEARCH to one of the names returned by the "tools" action.' }, 501)
      let extra: Record<string, unknown> = {}
      try {
        extra = JSON.parse(Deno.env.get('SWIGGY_EXTRA_ARGS') ?? '{}')
      } catch {
        return reply({ error: 'setup_required', detail: 'SWIGGY_EXTRA_ARGS is not valid JSON.' }, 501)
      }
      const queryText = query || 'popular'
      let { args, missing } = buildToolArgs(tool, { query: queryText, extra })
      const addressKeys = [...new Set([
        ...Object.keys(tool.inputSchema?.properties ?? {}),
        ...(tool.inputSchema?.required ?? []),
      ])].filter((key) => /^address_?id$/i.test(key))
      const needsAddress = addressKeys.some((key) => args[key] === undefined)
      let resolvedAddressId: string | null = null
      if (needsAddress) {
        const addressTool = tools.find((candidate) => candidate.name === 'get_addresses')
        if (!addressTool) return reply({ error: 'setup_required', detail: 'Swiggy requires a delivery address, but does not expose get_addresses for this account.' }, 501)
        const addressResult = await mcp.callTool(addressTool.name, {})
        const addressPayload = extractPayload(addressResult)
        if (addressResult.isError || (addressPayload && typeof addressPayload === 'object' && (addressPayload as Record<string, unknown>).success === false)) {
          const message = addressResult.content?.find((part) => part.type === 'text' && typeof part.text === 'string')?.text
          return reply({ error: 'swiggy_error', detail: (message ?? 'Swiggy could not load your saved addresses.').slice(0, 200) }, 502)
        }
        resolvedAddressId = resolveDefaultAddressId(addressPayload)
        if (!resolvedAddressId) return reply({ error: 'setup_required', detail: 'No saved Swiggy delivery address was found. Add an address in Swiggy and try again.' }, 501)
        const withAddress = { ...extra }
        for (const key of addressKeys) if (args[key] === undefined) withAddress[key] = resolvedAddressId
        ;({ args, missing } = buildToolArgs(tool, { query: queryText, extra: withAddress }))
      }
      if (missing.length) return reply({ error: 'setup_required', tool: tool.name, missing, detail: `The Swiggy search tool needs: ${missing.join(', ')}. Provide them in SWIGGY_EXTRA_ARGS.` }, 501)

      let result = await mcp.callTool(tool.name, args)
      const resultText = result.content?.find((part) => part.type === 'text' && typeof part.text === 'string')?.text ?? ''
      if (result.isError && !resolvedAddressId && /address[_ ]?id.*required|required.*address[_ ]?id/i.test(resultText)) {
        const addressTool = tools.find((candidate) => candidate.name === 'get_addresses')
        if (addressTool) {
          const addressResult = await mcp.callTool(addressTool.name, {})
          const addressId = resolveDefaultAddressId(extractPayload(addressResult))
          if (addressId) {
            const addressKey = addressKeys[0] ?? 'addressId'
            result = await mcp.callTool(tool.name, { ...args, [addressKey]: addressId })
          }
        }
      }
      if (result.isError) return reply({ error: 'swiggy_error', detail: (result.content?.[0]?.text ?? 'Swiggy could not complete the search.').slice(0, 200) }, 502)
      const items = normalizeFoods(extractPayload(result), { priceDivisor: Number(Deno.env.get('SWIGGY_PRICE_DIVISOR') ?? 1) || 1, limit: 40 })
      return reply({ items, tool: tool.name, attribution: 'Powered by Swiggy' })
    }

    return reply({ error: 'Unknown action.' }, 400)
  } catch (error) {
    if (error instanceof McpError) {
      if (error.code === 'unauthorized') {
        await admin.from('swiggy_connections').delete().eq('user_id', user.id)
        return reply({ error: 'reconnect' }, 401)
      }
      if (error.code === 'rate_limited') return reply({ error: 'Swiggy is busy. Please try again shortly.' }, 429)
      return reply({ error: 'swiggy_error', detail: error.message }, 502)
    }
    return reply({ error: 'Unexpected error while talking to Swiggy.' }, 500)
  }
})
