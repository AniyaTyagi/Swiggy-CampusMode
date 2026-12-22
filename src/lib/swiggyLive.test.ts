import { beforeEach, describe, expect, it, vi } from 'vitest'
import { demoFoods, recommendFoods } from './catalog'
import { liveItemsToFoods, readSwiggyReturn, type LiveItem } from './swiggyLive'

const search = vi.hoisted(() => vi.fn())
vi.mock('./swiggyLive', async (importOriginal) => ({ ...(await importOriginal<typeof import('./swiggyLive')>()), searchSwiggy: search }))

const item = (overrides: Partial<LiveItem>): LiveItem => ({ id: 'x', name: 'Dish', price: 100, restaurant: 'R', rating: 4, time: 25, veg: true, ...overrides })
const base = { vegetarian: false, spicy: false, maxMinutes: 90, keywords: [] as string[] }

describe('liveItemsToFoods', () => {
  const items = [item({ id: 'v', veg: true }), item({ id: 'n', veg: false }), item({ id: 'u', veg: null }), item({ id: 's', name: 'Peri Peri Fries' })]

  it('keeps every dish when there is no diet filter and marks them as read-only Swiggy items', () => {
    const { foods, unlabelled } = liveItemsToFoods(items, { vegetarian: false, nonVegetarian: false })
    expect(foods).toHaveLength(4)
    expect(unlabelled).toBe(0)
    expect(foods.every((food) => food.source === 'swiggy' && food.id.startsWith('swiggy:'))).toBe(true)
    expect(foods.find((food) => food.id === 'swiggy:s')?.spicy).toBe(true)
    expect(foods[0].image).toMatch(/^data:image\/svg/)
  })

  it('never lets a dish with an unknown veg label through a veg or non-veg filter', () => {
    expect(liveItemsToFoods(items, { vegetarian: true, nonVegetarian: false })).toMatchObject({ unlabelled: 1 })
    expect(liveItemsToFoods(items, { vegetarian: true, nonVegetarian: false }).foods.map((food) => food.id)).toEqual(['swiggy:v', 'swiggy:s'])
    expect(liveItemsToFoods(items, { vegetarian: false, nonVegetarian: true }).foods.map((food) => food.id)).toEqual(['swiggy:n'])
  })
})

describe('readSwiggyReturn', () => {
  it('only trusts a return when this tab started a sign-in', () => {
    expect(readSwiggyReturn('?code=abc&state=xyz', true)).toEqual({ code: 'abc', state: 'xyz' })
    expect(readSwiggyReturn('?code=abc&state=xyz', false)).toBeNull()
    expect(readSwiggyReturn('?code=abc', true)).toBeNull()
    expect(readSwiggyReturn('', true)).toBeNull()
    expect(readSwiggyReturn(`?code=${'a'.repeat(3000)}&state=x`, true)).toBeNull()
  })
})

describe('recommendFoods with the live Swiggy menu', () => {
  beforeEach(() => search.mockReset())

  it('ranks live dishes by budget, time and diet and keeps them read-only', async () => {
    search.mockResolvedValue({ ok: true, items: [
      item({ id: 'a', name: 'Paneer Wrap', price: 120, rating: 4.2, time: 25 }),
      item({ id: 'b', name: 'Chicken Roll', price: 140, rating: 4.9, time: 25, veg: false }),
      item({ id: 'c', name: 'Too Pricey', price: 400, rating: 5 }),
      item({ id: 'd', name: 'Too Slow', price: 90, rating: 5, time: 70 }),
      item({ id: 'e', name: 'Unlabelled', price: 80, veg: null }),
    ] })
    const all = await recommendFoods('x', 200, demoFoods, { ...base, maxMinutes: 40, live: true })
    expect(all.source).toBe('swiggy')
    expect(all.provider).toBe('Swiggy MCP (live)')
    expect(all.items.map((food) => food.name)).toEqual(['Chicken Roll', 'Paneer Wrap', 'Unlabelled'])
    expect(all.items.every((food) => food.source === 'swiggy' && food.reason.includes('Swiggy'))).toBe(true)
    const veg = await recommendFoods('x', 200, demoFoods, { ...base, maxMinutes: 40, vegetarian: true, live: true })
    expect(veg.items.map((food) => food.name)).toEqual(['Paneer Wrap'])
    expect(veg.liveNotice).toMatch(/no veg\/non-veg label/)
  })

  it('sends only the dish words to Swiggy and returns at most five dishes', async () => {
    search.mockResolvedValue({ ok: true, items: Array.from({ length: 12 }, (_, i) => item({ id: `i${i}`, name: `Dish ${i}`, price: 50 + i })) })
    const result = await recommendFoods('paneer rolls under 300', 300, demoFoods, { ...base, keywords: ['paneer', 'roll'], live: true })
    expect(search).toHaveBeenCalledWith('paneer roll')
    expect(result.items).toHaveLength(5)
  })

  it('falls back to the campus catalog with a clear notice when Swiggy fails', async () => {
    search.mockResolvedValue({ ok: false, reason: 'setup_required', detail: 'The Swiggy search tool needs: address_id.' })
    const result = await recommendFoods('x', 200, demoFoods, { ...base, live: true })
    expect(result.source).toBe('catalog')
    expect(result.liveNotice).toContain('address_id')
    expect(result.items.length).toBeGreaterThan(0)
    expect(result.items.every((food) => food.source !== 'swiggy')).toBe(true)
  })

  it('does not call Swiggy unless live mode was requested', async () => {
    const result = await recommendFoods('x', 200, demoFoods, base)
    expect(search).not.toHaveBeenCalled()
    expect(result.source).toBe('catalog')
    expect(result.liveNotice).toBeUndefined()
  })
})
