import { describe, expect, it } from 'vitest'
import { firstRelation } from './relations'

describe('firstRelation', () => {
  it('handles object, array, empty and null relationship values', () => {
    const campus = { name: 'Bennett University' }
    expect(firstRelation(campus)).toBe(campus)
    expect(firstRelation([campus])).toBe(campus)
    expect(firstRelation([])).toBeNull()
    expect(firstRelation(null)).toBeNull()
    expect(firstRelation(undefined)).toBeNull()
  })
})
