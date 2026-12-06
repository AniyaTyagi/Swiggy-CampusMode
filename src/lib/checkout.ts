export type PricedLine = { price: number; quantity: number }

export function calculateCheckout(lines: PricedLine[], deliveryFee = 20, taxRate = 0.05) {
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0)
  const tax = Math.round(subtotal * taxRate)
  return { subtotal, deliveryFee, tax, total: subtotal + deliveryFee + tax }
}
