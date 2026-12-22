import type { Food } from './catalog'
import { stem } from './promptParser'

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

/** Drinks and desserts are not a meal: a message with no dish word ("hungry in 30 min") should not surface them. */
const isNonMeal = (food: Food) => food.tags.includes('beverage') || food.tags.includes('dessert')

export type RankOptions = RecommendationConstraints & {
  nonVegetarian?: boolean
  avoidSpicy?: boolean
  keywords?: string[]
  cheap?: boolean
  /** The budget is shared by this many people; each dish must fit budget / people. */
  people?: number
}

export type RankResult = {
  items: Food[]
  /** Keywords from the prompt that no dish in the whole catalog matches (e.g. "coffee"). */
  unmatchedKeywords: string[]
  /** True when dish keywords actually influenced the ranking. When keywords were typed but none exist on the menu, items is empty. */
  keywordsApplied: boolean
}

function tokens(text: string): string[] {
  return text.toLowerCase().split(/[^a-z]+/).filter(Boolean).map(stem)
}

function keywordScore(food: Food, keyword: string): number {
  const nameTokens = tokens(food.name)
  const otherTokens = [...tokens(food.cuisine), ...tokens(food.category ?? ''), ...tokens(food.restaurant), ...food.tags.flatMap(tokens)]
  if (nameTokens.includes(keyword)) return 3
  if (otherTokens.includes(keyword)) return 1.5
  // Allow a dish word like "paneer" to match "Paneer Tikka" style compounds and sub-words ("biryani" in "dum-biryani").
  if (keyword.length >= 4 && nameTokens.some((token) => token.includes(keyword))) return 1
  return 0
}

/** Ranks the catalog for a parsed craving: hard constraints first, then dish relevance, then price/rating. */
export function rankRecommendations(foods: Food[], options: RankOptions): RankResult {
  const keywords = options.keywords ?? []
  const people = Math.max(1, options.people ?? 1)
  const perPerson = options.budget / people

  const matchesInCatalog = keywords.filter((keyword) => foods.some((food) => food.available && keywordScore(food, keyword) > 0))
  const unmatchedKeywords = keywords.filter((keyword) => !matchesInCatalog.includes(keyword))
  const keywordsApplied = matchesInCatalog.length > 0

  const eligible = foods
    .filter((food) => food.available && food.price <= perPerson)
    .filter((food) => !options.vegetarian || food.veg)
    .filter((food) => !options.nonVegetarian || !food.veg)
    .filter((food) => !options.spicy || food.spicy)
    .filter((food) => !options.avoidSpicy || !food.spicy)
    .filter((food) => food.time <= options.maxMinutes)
    .filter((food) => keywords.length > 0 || !isNonMeal(food))

  const scored = eligible
    .map((food) => ({ food, score: keywordsApplied ? matchesInCatalog.reduce((sum, keyword) => sum + keywordScore(food, keyword), 0) : 0 }))
    .filter(({ score }) => !keywordsApplied || score > 0)
    .filter(() => keywords.length === 0 || keywordsApplied)
    .sort((a, b) =>
      b.score - a.score
      || (options.cheap ? a.food.price - b.food.price : 0)
      || b.food.rating - a.food.rating
      || a.food.price - b.food.price
      || a.food.name.localeCompare(b.food.name))

  const items = scored.map(({ food }) => {
    const matched = matchesInCatalog.filter((keyword) => keywordScore(food, keyword) > 0)
    const parts = [
      matched.length ? `Matches ${matched.join(' + ')}` : '',
      options.vegetarian ? 'veg' : options.nonVegetarian ? 'non-veg' : '',
      options.spicy ? 'spicy' : options.avoidSpicy ? 'not spicy' : '',
      `₹${food.price} fits your budget`,
    ].filter(Boolean)
    return { ...food, reason: parts.join(' · ') }
  })
  return { items, unmatchedKeywords, keywordsApplied }
}
