export function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  const first = Array.isArray(value) ? value[0] : value
  return first ?? null
}
