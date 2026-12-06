import { describe, expect, it } from 'vitest'
import { calculateCheckout } from './checkout'

describe('calculateCheckout', () => {
  it('calculates subtotal, delivery, tax and total from quantities', () => {
    expect(calculateCheckout([{ price: 129, quantity: 2 }, { price: 89, quantity: 1 }])).toEqual({
      subtotal: 347,
      deliveryFee: 20,
      tax: 17,
      total: 384,
    })
  })

  it('supports empty cart calculation', () => {
    expect(calculateCheckout([], 0)).toEqual({ subtotal: 0, deliveryFee: 0, tax: 0, total: 0 })
  })
})
