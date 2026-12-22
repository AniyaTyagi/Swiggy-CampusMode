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

  let input: { prompt?: unknown; budget?: unknown; dietary?: unknown; spicy?: unknown; avoidSpicy?: unknown; cheap?: unknown; people?: unknown; maxMinutes?: unknown }
  try {
    input = await request.json()
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400, headers: corsHeaders })
  }
  const prompt = typeof input.prompt === 'string' ? input.prompt.slice(0, 500) : ''
  const budget = Number(input.budget)
  const maxMinutes = Number(input.maxMinutes ?? 90)
  const dietary = Array.isArray(input.dietary) ? input.dietary.filter((item): item is string => typeof item === 'string').slice(0, 8) : []
  const spicy = input.spicy === true
  const avoidSpicy = input.avoidSpicy === true && !spicy
  const cheap = input.cheap === true
  const people = Number.isInteger(Number(input.people)) ? Math.min(20, Math.max(1, Number(input.people))) : 1
  const perPersonBudget = budget / people
  const vegetarianOnly = dietary.includes('vegetarian')
  const nonVegetarianOnly = !vegetarianOnly && dietary.includes('non_vegetarian')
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
    const tags: string[] = Array.isArray(item.tags) ? item.tags : []
    return restaurant?.is_open && restaurant.average_delivery_minutes <= maxMinutes
      && item.price <= perPersonBudget
      && (!vegetarianOnly || ['vegetarian', 'vegan'].includes(item.dietary_type))
      && (!nonVegetarianOnly || !['vegetarian', 'vegan'].includes(item.dietary_type))
      && (!spicy || tags.includes('spicy'))
      && (!avoidSpicy || !tags.includes('spicy'))
  })
  const ratingOf = (item: (typeof eligible)[number]) => {
    const restaurant = Array.isArray(item.restaurant) ? item.restaurant[0] : item.restaurant
    return Number(restaurant?.rating ?? 0)
  }
  // Deterministic order: cheapest first when asked, otherwise best-rated, then cheapest.
  let rankedIds = eligible.slice()
    .sort((a, b) => (cheap ? a.price - b.price : ratingOf(b) - ratingOf(a) || a.price - b.price))
    .slice(0, 5).map((item) => item.id)
  let provider = 'deterministic'
  const mlUrl = Deno.env.get('ML_API_URL')
  const mlKey = Deno.env.get('ML_API_KEY')
  if (mlUrl && mlKey && eligible.length > 0) {
    try {
      const response = await fetch(mlUrl, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': mlKey }, signal: AbortSignal.timeout(4000), body: JSON.stringify({ query: prompt || 'popular food', budget: perPersonBudget, vegetarian_only: vegetarianOnly, spicy_only: spicy, max_time: maxMinutes, top_n: 5 }) })
      if (response.ok) {
        const result = await response.json()
        const allowed = new Set(eligible.map((item) => item.id))
        const proposed = Array.isArray(result.recommendations) ? result.recommendations.map((item: { id?: unknown }) => item.id) : []
        const validIds = [...new Set(proposed.filter((id: unknown): id is string => typeof id === 'string' && allowed.has(id)))].slice(0, 5)
        if (validIds.length > 0) { rankedIds = validIds; provider = 'campus-mode-tfidf' }
      }
    } catch { provider = 'deterministic' }
  }

  return Response.json({ item_ids: rankedIds, provider, ml_configured: Boolean(mlUrl && mlKey) }, { headers: corsHeaders })
})
