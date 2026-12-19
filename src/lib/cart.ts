import type { Food } from './catalog'

export type CartLineInput = {
  menu_item_id: string
  quantity: number
  customization_ids: string[]
}

export function getFoodUnitPrice(food: Food): number {
  return food.price + (food.selectedCustomizations ?? []).reduce((sum, item) => sum + item.additionalPrice, 0)
}

export function calculateCartSubtotal(items: Food[]): number {
  return items.reduce((sum, item) => sum + getFoodUnitPrice(item), 0)
}

export function groupCartItems(items: Food[]): CartLineInput[] {
  const lines = new Map<string, CartLineInput>()
  items.forEach((item) => {
    const customizationIds = [...new Set((item.selectedCustomizations ?? []).map((customization) => customization.id))].sort()
    const key = `${item.id}:${customizationIds.join(',')}`
    const line = lines.get(key)
    if (line) line.quantity += 1
    else lines.set(key, { menu_item_id: item.id, quantity: 1, customization_ids: customizationIds })
  })
  return Array.from(lines.values())
}
