import type { Food } from './catalog'

export type RecommendationConstraints = {
  budget: number
  vegetarian: boolean
  spicy: boolean
  maxMinutes: number
}

export function filterRecommendations(foods: Food[], constraints: RecommendationConstraints): Food[] {
  return foods
    .filter((food) => food.available && food.price <= constraints.budget)
    .filter((food) => !constraints.vegetarian || food.veg)
    .filter((food) => !constraints.spicy || food.spicy)
    .filter((food) => food.time <= constraints.maxMinutes)
    .sort((a, b) => b.rating - a.rating || a.price - b.price)
}
