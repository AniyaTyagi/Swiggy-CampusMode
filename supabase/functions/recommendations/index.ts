import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: corsHeaders })

  const authorization = request.headers.get('Authorization')
  if (!authorization) return Response.json({ error: 'Authentication required' }, { status: 401, headers: corsHeaders })

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!url || !anonKey) return Response.json({ error: 'Recommendation service is not configured.' }, { status: 503, headers: corsHeaders })

  const client = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } })
  const { data: { user }, error: authError } = await client.auth.getUser()
  if (authError || !user) return Response.json({ error: 'Authentication required' }, { status: 401, headers: corsHeaders })
  const { data: withinRateLimit, error: rateLimitError } = await client.rpc('consume_recommendation_request')
  if (rateLimitError) return Response.json({ error: 'Recommendation service is temporarily unavailable.' }, { status: 503, headers: corsHeaders })
  if (!withinRateLimit) return Response.json({ error: 'Too many requests. Please try again in a minute.' }, { status: 429, headers: corsHeaders })

  let input: { prompt?: unknown; budget?: unknown; dietary?: unknown; maxMinutes?: unknown }
  try {
    input = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400, headers: corsHeaders })
  }
  const prompt = typeof input.prompt === 'string' ? input.prompt.slice(0, 500) : ''
  const budget = Number(input.budget)
  const maxMinutes = Number(input.maxMinutes ?? 90)
  const dietary = Array.isArray(input.dietary) ? input.dietary.filter((item): item is string => typeof item === 'string').slice(0, 8) : []
  if (!Number.isFinite(budget) || budget < 1 || budget > 100000 || !Number.isFinite(maxMinutes) || maxMinutes < 1 || maxMinutes > 240) {
    return Response.json({ error: 'Budget or time limit is invalid.' }, { status: 400, headers: corsHeaders })
  }

  const { data: candidates, error: catalogError } = await client
    .from('menu_items')
    .select('id,name,price,dietary_type,tags,restaurant:restaurants!inner(name,cuisine,rating,average_delivery_minutes,is_open)')
    .eq('is_available', true)
    .eq('restaurants.is_open', true)
    .lte('price', budget)
  if (catalogError) return Response.json({ error: 'Could not load available menu items.' }, { status: 502, headers: corsHeaders })

  const eligible = (candidates ?? []).filter((item) => {
    const restaurant = Array.isArray(item.restaurant) ? item.restaurant[0] : item.restaurant
    return restaurant?.is_open && restaurant.average_delivery_minutes <= maxMinutes
      && (!dietary.includes('vegetarian') || ['vegetarian', 'vegan'].includes(item.dietary_type))
  })
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  let rankedIds = eligible
    .sort((a, b) => Number(b.price <= budget) - Number(a.price <= budget) || a.price - b.price)
    .slice(0, 5)
    .map((item) => item.id)
  let provider = 'deterministic'

  if (apiKey && eligible.length > 0) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: Deno.env.get('OPENAI_MODEL') ?? 'gpt-4o-mini',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'Rank only the provided menu items for the student request. Return JSON {"item_ids":["id"]}. Never invent IDs, items, prices, or restaurants.' },
          { role: 'user', content: JSON.stringify({ prompt, budget, dietary, candidates: eligible }) },
        ],
      }),
    })
    if (response.ok) {
      const completion = await response.json()
      try {
        const proposed = JSON.parse(completion.choices[0].message.content).item_ids
        const allowed = new Set(eligible.map((item) => item.id))
        if (Array.isArray(proposed)) {
          rankedIds = [...new Set(proposed.filter((id: unknown): id is string => typeof id === 'string' && allowed.has(id)))].slice(0, 5)
          provider = 'openai'
        }
      } catch {
        provider = 'deterministic'
      }
    }
  }

  return Response.json({ item_ids: rankedIds, provider, ai_configured: Boolean(apiKey) }, { headers: corsHeaders })
})
