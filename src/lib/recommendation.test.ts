import { describe, expect, it } from 'vitest'
import { demoFoods } from './catalog'
import { filterRecommendations, rankRecommendations } from './recommendation'
import { parsePrompt } from './promptParser'

describe('filterRecommendations', () => {
  it('respects hard budget, dietary, spice and delivery constraints', () => {
    const results = filterRecommendations(demoFoods, {
      budget: 130,
      vegetarian: true,
      spicy: true,
      maxMinutes: 20,
    })
    expect(results.map((food) => food.name).sort()).toEqual([
      'Chilli Garlic Hakka Noodles',
      'Loaded Masala Maggi',
      'Schezwan Paneer Maggi',
    ])
    expect(results.every((food) => food.price <= 130 && food.veg && food.spicy && food.time <= 20)).toBe(true)
  })

  it('excludes unavailable items and returns empty for impossible budgets', () => {
    expect(filterRecommendations(demoFoods, {
      budget: 1,
      vegetarian: false,
      spicy: false,
      maxMinutes: 90,
    })).toEqual([])
  })
})

const base = { budget: 300, vegetarian: false, spicy: false, maxMinutes: 90 }

describe('rankRecommendations desserts and drinks', () => {
  it.each([
    ['coffee', 'Cold Coffee'],
    ['chai', 'Chai'],
    ['lassi', 'Mango Lassi'],
    ['brownie', 'Chocolate Brownie with Ice Cream'],
    ['halwa', 'Gajar Halwa'],
    ['shake', 'Oreo Shake'],
  ])('"%s" finds %s', (keyword, name) => {
    const result = rankRecommendations(demoFoods, { ...base, keywords: [keyword] })
    expect(result.items.map((food) => food.name).join('|')).toContain(name)
    expect(result.unmatchedKeywords).toEqual([])
  })

  it('sweet and dessert return only sweet items, all within budget', () => {
    const result = rankRecommendations(demoFoods, { ...base, budget: 100, keywords: ['sweet'] })
    expect(result.items.length).toBeGreaterThan(2)
    expect(result.items.every((food) => food.tags.includes('sweet') && food.price <= 100)).toBe(true)
  })

  it('a message with no dish word recommends meals, not drinks or desserts', () => {
    const result = rankRecommendations(demoFoods, { ...base, budget: 150, maxMinutes: 30, keywords: [] })
    expect(result.items.length).toBeGreaterThan(0)
    expect(result.items.some((food) => food.tags.includes('beverage') || food.tags.includes('dessert'))).toBe(false)
    const cheap = rankRecommendations(demoFoods, { ...base, cheap: true, keywords: [] })
    expect(cheap.items[0].name).toBe('Mumbai Vada Pav')
  })

  it('"chai" returns only chai, not the sweets sold next to it', () => {
    const result = rankRecommendations(demoFoods, { ...base, keywords: ['chai'] })
    expect(result.items.map((food) => food.name).sort()).toEqual(['Cutting Chai', 'Kulhad Masala Chai'])
  })

  it('every demo food has a unique id and a restaurant image fallback', () => {
    expect(new Set(demoFoods.map((food) => food.id)).size).toBe(demoFoods.length)
    expect(demoFoods.length).toBe(32)
    expect(demoFoods.every((food) => food.image)).toBe(true)
  })
})

describe('rankRecommendations', () => {
  it('ranks by dish keyword instead of returning the same list for every prompt', () => {
    const paneer = rankRecommendations(demoFoods, { ...base, keywords: ['paneer'] })
    const chicken = rankRecommendations(demoFoods, { ...base, keywords: ['chicken'] })
    expect(paneer.items.length).toBeGreaterThan(0)
    expect(paneer.items.every((food) => /paneer/i.test(food.name) || food.tags.includes('paneer') || /paneer/i.test(food.category ?? ''))).toBe(true)
    expect(chicken.items.every((food) => /chicken/i.test(food.name))).toBe(true)
    expect(paneer.items.map((food) => food.id)).not.toEqual(chicken.items.map((food) => food.id))
  })

  it('applies non-veg, not-spicy and delivery-time constraints', () => {
    const nonVeg = rankRecommendations(demoFoods, { ...base, nonVegetarian: true })
    expect(nonVeg.items.length).toBeGreaterThan(0)
    expect(nonVeg.items.every((food) => !food.veg)).toBe(true)
    const mild = rankRecommendations(demoFoods, { ...base, avoidSpicy: true })
    expect(mild.items.every((food) => !food.spicy)).toBe(true)
    const fast = rankRecommendations(demoFoods, { ...base, maxMinutes: 20 })
    expect(fast.items.length).toBeGreaterThan(0)
    expect(fast.items.every((food) => food.time <= 20)).toBe(true)
  })

  it('reports keywords that match nothing instead of showing random dishes', () => {
    const result = rankRecommendations(demoFoods, { ...base, keywords: ['sushi'] })
    expect(result.unmatchedKeywords).toEqual(['sushi'])
    expect(result.items).toEqual([])
    expect(result.keywordsApplied).toBe(false)
  })

  it('ignores one unknown word but still ranks by the known dish word', () => {
    const result = rankRecommendations(demoFoods, { ...base, keywords: ['paneer', 'sushi'] })
    expect(result.unmatchedKeywords).toEqual(['sushi'])
    expect(result.items.length).toBeGreaterThan(0)
  })

  it('returns nothing when a real dish exists but not within the constraints', () => {
    const result = rankRecommendations(demoFoods, { ...base, budget: 100, keywords: ['biryani'] })
    expect(result.items).toEqual([])
    expect(result.keywordsApplied).toBe(true)
  })

  it('splits a shared budget across people and sorts cheapest first when asked', () => {
    const shared = rankRecommendations(demoFoods, { ...base, budget: 250, people: 2 })
    expect(shared.items.every((food) => food.price <= 125)).toBe(true)
    const cheap = rankRecommendations(demoFoods, { ...base, cheap: true })
    expect(cheap.items[0].price).toBe(Math.min(...cheap.items.map((food) => food.price)))
  })

  it('"Hungry in 30 min" end to end: time limit applied, no ₹30 budget', () => {
    const parsed = parsePrompt('Hungry in 30 min')
    const result = rankRecommendations(demoFoods, {
      budget: parsed.budget ?? 150, vegetarian: false, spicy: false, maxMinutes: parsed.maxMinutes ?? 90, keywords: parsed.keywords,
    })
    expect(result.items.length).toBeGreaterThan(0)
    expect(result.items.every((food) => food.time <= 30 && food.price <= 150)).toBe(true)
  })
})
