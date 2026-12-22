/**
 * Turns a free-text craving ("hungry in 30 min, veg under ₹150") into structured
 * constraints. Time phrases are removed BEFORE the budget is read, so "30 min"
 * can never be mistaken for ₹30.
 */

export type ParsedPrompt = {
  /** Total budget in rupees, or null when the message does not state one. */
  budget: number | null
  /** Maximum delivery time in minutes, or null. */
  maxMinutes: number | null
  /** 'veg' / 'nonveg' when stated, otherwise null. */
  diet: 'veg' | 'nonveg' | null
  spicy: boolean
  avoidSpicy: boolean
  cheap: boolean
  /** Number of people the budget is shared between (default 1). */
  people: number
  /** Stemmed, de-noised words that describe the dish the user wants. */
  keywords: string[]
  /** Original word the user typed for each keyword, for messages ("beverage" -> "coffee"). */
  keywordLabels: Record<string, string>
  /** Human-readable problems, e.g. an impossible budget. */
  issues: string[]
}

export const MAX_MINUTES = 240
export const MAX_BUDGET = 100000

const WORD_NUMBERS: Record<string, number> = {
  ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, four: 4, paanch: 5, panch: 5, five: 5,
  chhe: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const WORD_NUMBER_PATTERN = Object.keys(WORD_NUMBERS).join('|')

const STOPWORDS = new Set([
  'i', 'im', 'i\'m', 'am', 'a', 'an', 'the', 'and', 'or', 'but', 'is', 'are', 'be', 'to', 'of', 'in', 'on', 'at', 'by',
  'for', 'with', 'without', 'my', 'me', 'we', 'us', 'our', 'you', 'it', 'this', 'that', 'some', 'any', 'one',
  'want', 'wants', 'need', 'needs', 'crave', 'craving', 'cravings', 'like', 'love', 'get', 'give', 'show', 'find',
  'suggest', 'recommend', 'please', 'pls', 'something', 'anything', 'stuff', 'thing', 'things', 'food', 'meal', 'eat',
  'eating', 'hungry', 'hunger', 'bhookh', 'bhuk', 'bhukh', 'very', 'really', 'so', 'too', 'much', 'more', 'little', 'bit',
  'have', 'has', 'got', 'hav', 'budget', 'under', 'below', 'within', 'upto', 'up', 'max', 'maximum', 'around', 'about',
  'only', 'just', 'total', 'rupee', 'rupees', 'rupaye', 'rs', 'inr', 'now', 'today', 'tonight', 'tomorrow', 'break',
  'good', 'best', 'nice', 'tasty', 'delicious', 'can', 'could', 'would', 'should', 'will', 'what', 'which', 'where', 'how',
  'mujhe', 'mera', 'meri', 'mere', 'chahiye', 'chahie', 'khana', 'khane', 'ka', 'ki', 'ke', 'me', 'mein', 'se', 'hai', 'hu', 'hun',
  'person', 'people', 'persons', 'pax', 'two', 'three', 'four', 'also', 'plus', 'etc', 'not', 'no', 'non', 'less',
  'evening', 'morning', 'afternoon', 'late', 'night', 'time', 'quickly', 'fast', 'soon', 'hurry', 'asap',
  'min', 'mins', 'minute', 'minutes', 'hr', 'hrs', 'hour', 'hours', 'per', 'each', 'veg', 'vegetarian', 'nonveg', 'spicy', 'spice',
])

/** Hinglish / colloquial words → catalog vocabulary. */
const SYNONYMS: Record<string, string> = {
  teekha: 'spicy', teekhi: 'spicy', chatpata: 'spicy', masaledar: 'spicy', mitha: 'sweet', meetha: 'sweet',
  dessert: 'sweet', desserts: 'sweet', mithai: 'sweet', tea: 'chai', milkshake: 'shake', drink: 'beverage', drinks: 'beverage',
  juice: 'beverage', coldrink: 'beverage',
  snack: 'snacks', nashta: 'snacks', naashta: 'snacks', dinner: 'dinner', lunch: 'lunch', breakfast: 'breakfast',
  midnight: 'midnight', roti: 'roti', chawal: 'rice', noodles: 'noodle', maggie: 'maggi', burger: 'burger',
}

export function stem(word: string): string {
  const w = word.toLowerCase()
  if (w.length <= 3) return w
  if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2)
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`
  if (w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us')) return w.slice(0, -1)
  return w
}

function wordAmount(raw: string): number | null {
  // "two hundred", "hundred", "sau", "do sau", "teen sau pachas" (partial), "fifty", "hundred fifty"
  const tokens = raw.toLowerCase().split(/\s+/).filter(Boolean)
  let total = 0
  let current = 0
  let seen = false
  for (const token of tokens) {
    if (token in WORD_NUMBERS) { current += WORD_NUMBERS[token]; seen = true }
    else if (token === 'hundred' || token === 'sau') { current = (current || 1) * 100; total += current; current = 0; seen = true }
    else if (token === 'thousand' || token === 'hazaar' || token === 'hazar') { current = (current || 1) * 1000; total += current; current = 0; seen = true }
    else return null
  }
  total += current
  return seen && total > 0 ? total : null
}

function extractMinutes(text: string): { minutes: number | null; rest: string } {
  let rest = text
  let minutes: number | null = null
  const take = (regex: RegExp, toMinutes: (match: RegExpMatchArray) => number) => {
    const match = rest.match(regex)
    if (!match) return
    const value = toMinutes(match)
    if (Number.isFinite(value) && value > 0) minutes = minutes === null ? value : Math.min(minutes, value)
    rest = rest.replace(match[0], ' ')
  }
  take(/\b(?:half an hour|aadha ghanta|aadha ghante)\b/, () => 30)
  take(/\b(?:an|one|1)\s*(?:hour|hr)\s*(?:and a half|and half)\b/, () => 90)
  take(/\b(?:an hour|ek ghanta|ek ghante)\b/, () => 60)
  take(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|ghante|ghanta)\b/, (m) => Number(m[1]) * 60)
  take(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|minute|min|mnts?)\b/, (m) => Number(m[1]))
  return { minutes, rest }
}

function extractBudget(text: string): { budget: number | null; rest: string; issues: string[] } {
  const issues: string[] = []
  const patterns: { regex: RegExp; read: (match: RegExpMatchArray) => number | null }[] = [
    { regex: /(?:₹|\brs\.?|\binr\b)\s*(\d+(?:\.\d+)?)/, read: (m) => Number(m[1]) },
    { regex: /(\d+(?:\.\d+)?)\s*(?:₹|\/-|rs\b\.?|rupees?\b|rupaye\b|rupay\b|inr\b)/, read: (m) => Number(m[1]) },
    { regex: new RegExp(`\\b((?:(?:${WORD_NUMBER_PATTERN})\\s+)?(?:hundred|sau|thousand|hazaar|hazar)(?:\\s+(?:${WORD_NUMBER_PATTERN}))?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety))\\s*(?:₹|rs\\b\\.?|rupees?|rupaye|rupay)`), read: (m) => wordAmount(m[1]) },
    { regex: /\b(?:under|below|upto|up to|within|max|maximum|budget(?: of| is)?|around|about|only|less than|not more than)\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)\b/, read: (m) => Number(m[1]) },
    { regex: new RegExp(`\\b(?:under|below|upto|up to|within|max|budget(?: of| is)?|less than)\\s+((?:(?:${WORD_NUMBER_PATTERN})\\s+)?(?:hundred|sau|thousand|hazaar)(?:\\s+(?:${WORD_NUMBER_PATTERN}))?|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety))\\b`), read: (m) => wordAmount(m[1]) },
  ]
  for (const { regex, read } of patterns) {
    const match = text.match(regex)
    if (!match) continue
    const value = read(match)
    const rest = text.replace(match[0], ' ')
    if (value === null || !Number.isFinite(value)) continue
    if (value < 1) return { budget: null, rest, issues: ['Budget must be at least ₹1.'] }
    if (value > MAX_BUDGET) return { budget: null, rest, issues: [`Budget cannot be above ₹${MAX_BUDGET.toLocaleString('en-IN')}.`] }
    return { budget: Math.round(value), rest, issues }
  }
  // Last resort: a single bare number >= 20 that is not a quantity/measure ("2 rolls", "4 people").
  const bare = [...text.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)(?![\d.])\s*([a-z%]*)/g)]
  if (bare.length === 1) {
    const value = Number(bare[0][1])
    const unit = bare[0][2]
    if (value >= 20 && !/^(?:people|persons?|pax|plates?|items?|pcs|pieces?|friends?|orders?|km|kms|g|gm|gms|grams?|kg|ml|percent|%|x)$/.test(unit)) {
      return { budget: Math.round(value), rest: text.replace(bare[0][0], ' '), issues }
    }
  }
  return { budget: null, rest: text, issues }
}

function extractPeople(text: string): { people: number; rest: string } {
  let rest = text
  let people = 1
  const match = rest.match(new RegExp(`\\bfor\\s+(\\d+|${WORD_NUMBER_PATTERN})(?:\\s+(?:people|persons?|pax|friends?))?\\b`))
  if (match) {
    const count = /^\d+$/.test(match[1]) ? Number(match[1]) : WORD_NUMBERS[match[1]]
    if (count >= 2 && count <= 20) { people = count; rest = rest.replace(match[0], ' ') }
  }
  const pair = rest.match(/\b(\d+|two|three|four)\s*(?:people|persons?|pax)\b/)
  if (pair) {
    const count = /^\d+$/.test(pair[1]) ? Number(pair[1]) : WORD_NUMBERS[pair[1]]
    if (count >= 2 && count <= 20) { people = count; rest = rest.replace(pair[0], ' ') }
  }
  return { people, rest }
}

export function parsePrompt(input: string): ParsedPrompt {
  let text = ` ${input.toLowerCase().replace(/[’‘]/g, '\'')} `
  text = text.replace(/(\d),(?=\d{2,3}\b)/g, '$1') // 1,500 -> 1500
  text = text.replace(/\bunder\s*(\d)/g, 'under $1')

  const issues: string[] = []
  const { minutes, rest: afterTime } = extractMinutes(text)
  text = afterTime
  const budgetResult = extractBudget(text)
  text = budgetResult.rest
  issues.push(...budgetResult.issues)
  const peopleResult = extractPeople(text)
  text = peopleResult.rest

  let maxMinutes = minutes
  if (maxMinutes !== null && maxMinutes > MAX_MINUTES) { maxMinutes = MAX_MINUTES; issues.push(`Delivery time limited to ${MAX_MINUTES} minutes.`) }

  // Negations first so "non veg" is never read as "veg" and "not spicy" never as "spicy".
  const nonVeg = /\b(?:non[\s-]?veg(?:etarian)?|not\s+veg(?:etarian)?|no\s+veg(?:etarian)?|nonveg)\b/.test(text)
  text = text.replace(/\b(?:non[\s-]?veg(?:etarian)?|not\s+veg(?:etarian)?|no\s+veg(?:etarian)?|nonveg)\b/g, ' ')
  const veg = !nonVeg && /\b(?:veg|vegetarian|vegan|pure veg|shakahari)\b/.test(text)
  text = text.replace(/\b(?:veg|vegetarian|vegan|pure veg|shakahari)\b/g, ' ')
  const avoidSpicy = /\b(?:not|no|non|less|without|zyada na|kam)\s+(?:too\s+|very\s+)?(?:spicy|spice|teekha|teekhi|chilli|mirchi)\b|\bmild\b|\bnot too spicy\b/.test(text)
  text = text.replace(/\b(?:not|no|non|less|without|zyada na|kam)\s+(?:too\s+|very\s+)?(?:spicy|spice|teekha|teekhi|chilli|mirchi)\b|\bmild\b/g, ' ')
  const spicy = !avoidSpicy && /\b(?:spicy|teekha|teekhi|chatpata|masaledar)\b/.test(text)
  const cheap = /\b(?:cheap|cheapest|sasta|sasti|affordable|low cost|economical|pocket friendly|budget friendly)\b/.test(text)
  text = text.replace(/\b(?:cheap|cheapest|sasta|sasti|affordable|low cost|economical|pocket friendly|budget friendly)\b/g, ' ')

  const keywords: string[] = []
  const keywordLabels: Record<string, string> = {}
  for (const raw of text.split(/[^a-z']+/)) {
    const token = raw.replace(/'/g, '')
    if (!token || STOPWORDS.has(token) || STOPWORDS.has(raw)) continue
    const mapped = SYNONYMS[token] ?? token
    if (mapped === 'spicy') continue
    const stemmed = stem(mapped)
    if (stemmed.length < 3 || keywords.includes(stemmed)) continue
    keywords.push(stemmed)
    keywordLabels[stemmed] = token
  }

  return {
    budget: budgetResult.budget,
    maxMinutes,
    diet: nonVeg ? 'nonveg' : veg ? 'veg' : null,
    spicy,
    avoidSpicy,
    cheap,
    people: peopleResult.people,
    keywords,
    keywordLabels,
    issues,
  }
}
