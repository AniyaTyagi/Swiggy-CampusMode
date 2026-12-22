import { describe, expect, it } from 'vitest'
import { parsePrompt, stem } from './promptParser'

describe('parsePrompt budget vs time', () => {
  it.each([
    ['Hungry in 30 min', null, 30],
    ['hungry in 30 minutes', null, 30],
    ['I am hungry in 30 minutes, budget ₹150', 150, 30],
    ['within 20 min under 150', 150, 20],
    ['₹200 in 20 minutes', 200, 20],
    ['budget ₹200 within 20 min', 200, 20],
    ['I need food in 1 hour under 300', 300, 60],
    ['half an hour, ₹120', 120, 30],
    ['30 min ₹80', 80, 30],
  ])('%s -> budget %s, minutes %s', (text, budget, minutes) => {
    const parsed = parsePrompt(text)
    expect(parsed.budget).toBe(budget)
    expect(parsed.maxMinutes).toBe(minutes)
  })
})

describe('parsePrompt budget formats', () => {
  it.each([
    ['budget 1,500 rupees', 1500],
    ['Rs 100 only', 100],
    ['100rs', 100],
    ['₹250', 250],
    ['250 rupees', 250],
    ['under 120', 120],
    ['under₹120', 120],
    ['hundred rupees', 100],
    ['two hundred rupees', 200],
    ['under fifty', 50],
    ['I have 200', 200],
    ['I want 2 paneer rolls under 300', 300],
    ['Suggest something spicy under ₹120 for my evening break', 120],
    ['₹150 · spicy', 150],
  ])('%s -> %s', (text, budget) => {
    expect(parsePrompt(text).budget).toBe(budget)
  })

  it('does not treat quantities or people as a budget', () => {
    expect(parsePrompt('2 paneer rolls').budget).toBeNull()
    expect(parsePrompt('food for 4 people').budget).toBeNull()
    expect(parsePrompt('something cheap').budget).toBeNull()
    expect(parsePrompt('spicy').budget).toBeNull()
    expect(parsePrompt('').budget).toBeNull()
  })

  it('flags impossible budgets', () => {
    expect(parsePrompt('₹0').issues[0]).toMatch(/at least/)
    expect(parsePrompt('₹0').budget).toBeNull()
    expect(parsePrompt('under ₹999999999').issues[0]).toMatch(/above/)
  })
})

describe('parsePrompt preferences', () => {
  it('reads diet with negation', () => {
    expect(parsePrompt('veg under 250').diet).toBe('veg')
    expect(parsePrompt('vegetarian meal ₹250').diet).toBe('veg')
    expect(parsePrompt('non veg ₹250').diet).toBe('nonveg')
    expect(parsePrompt('non-vegetarian ₹250').diet).toBe('nonveg')
    expect(parsePrompt('not veg please').diet).toBe('nonveg')
    expect(parsePrompt('chicken ₹250').diet).toBeNull()
  })

  it('reads spice with negation and Hinglish', () => {
    expect(parsePrompt('spicy ₹250')).toMatchObject({ spicy: true, avoidSpicy: false })
    expect(parsePrompt('not spicy ₹250')).toMatchObject({ spicy: false, avoidSpicy: true })
    expect(parsePrompt('mild please')).toMatchObject({ spicy: false, avoidSpicy: true })
    expect(parsePrompt('kuch teekha chahiye')).toMatchObject({ spicy: true })
  })

  it('reads group size and cheap intent', () => {
    expect(parsePrompt('₹250 for two')).toMatchObject({ budget: 250, people: 2 })
    expect(parsePrompt('₹300 for 3 people').people).toBe(3)
    expect(parsePrompt('sasta khana ₹100').cheap).toBe(true)
  })

  it('keeps only dish keywords, stemmed', () => {
    expect(parsePrompt('I want 2 paneer rolls under 300').keywords).toEqual(['paneer', 'roll'])
    expect(parsePrompt('hungry in 30 min').keywords).toEqual([])
    expect(parsePrompt('chicken biryani ₹300').keywords).toEqual(['chicken', 'biryani'])
    expect(parsePrompt('something sweet ₹300').keywords).toEqual(['sweet'])
    expect(parsePrompt('coffee ₹300').keywords).toEqual(['coffee'])
    expect(parsePrompt('cold drinks ₹100').keywords).toEqual(['cold', 'beverage'])
    expect(parsePrompt('cold drinks ₹100').keywordLabels).toEqual({ cold: 'cold', beverage: 'drinks' })
    expect(parsePrompt('chai or tea').keywords).toEqual(['chai'])
    expect(parsePrompt('gulab jamun dessert').keywords).toEqual(['gulab', 'jamun', 'sweet'])
    expect(parsePrompt('spicy snacks').keywords).toEqual(['snack'])
  })

  it('stems plurals consistently', () => {
    expect(stem('snacks')).toBe(stem('snack'))
    expect(stem('rolls')).toBe('roll')
    expect(stem('sandwiches')).toBe('sandwich')
    expect(stem('masala')).toBe('masala')
  })
})
