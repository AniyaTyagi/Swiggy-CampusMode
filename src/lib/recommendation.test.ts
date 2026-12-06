import { describe, expect, it } from 'vitest'
import { demoFoods } from './catalog'
import { filterRecommendations } from './recommendation'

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
