import { describe, expect, it } from 'vitest'
import { demoFoods } from './catalog'
import { calculateCartSubtotal, groupCartItems } from './cart'

describe('customized cart lines', () => {
  const cheese = { id: 'customization-cheese', name: 'Extra cheese', additionalPrice: 25, required: false }
  const vegetables = { id: 'customization-vegetables', name: 'Extra vegetables', additionalPrice: 20, required: false }

  it('includes selected customization prices in the subtotal', () => {
    const food = demoFoods[0]
    expect(calculateCartSubtotal([
      { ...food, selectedCustomizations: [cheese] },
      { ...food, selectedCustomizations: [vegetables] },
    ])).toBe((food.price + 25) + (food.price + 20))
  })

  it('groups identical customization choices and keeps different choices separate', () => {
    const food = demoFoods[0]
    expect(groupCartItems([
      { ...food, selectedCustomizations: [cheese, vegetables] },
      { ...food, selectedCustomizations: [vegetables, cheese] },
      { ...food, selectedCustomizations: [cheese] },
      food,
    ])).toEqual([
      { menu_item_id: food.id, quantity: 2, customization_ids: [cheese.id, vegetables.id] },
      { menu_item_id: food.id, quantity: 1, customization_ids: [cheese.id] },
      { menu_item_id: food.id, quantity: 1, customization_ids: [] },
    ])
  })
})
