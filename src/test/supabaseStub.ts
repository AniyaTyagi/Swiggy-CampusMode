// In-memory stand-in for @supabase/supabase-js, used only by Edge Function tests (see vite.config.ts alias).
type Row = Record<string, unknown>
export const store: { tables: Record<string, Row[]>; users: Record<string, string>; rateLimitOk: boolean } = { tables: {}, users: {}, rateLimitOk: true }
export const resetStore = () => { store.tables = { swiggy_connections: [], swiggy_oauth_sessions: [] }; store.users = { 'Bearer user-a': 'user-a', 'Bearer user-b': 'user-b' }; store.rateLimitOk = true }
resetStore()

const KEYS: Record<string, string> = { swiggy_connections: 'user_id', swiggy_oauth_sessions: 'state' }

function builder(table: string) {
  type Filter = (row: Row) => boolean
  const filters: Filter[] = []
  let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select'
  let payload: Row = {}
  const rows = () => (store.tables[table] ??= [])
  const run = () => {
    const matching = rows().filter((row) => filters.every((filter) => filter(row)))
    if (op === 'insert') {
      if (rows().some((row) => row[KEYS[table]] === payload[KEYS[table]])) return { data: null, error: { message: 'duplicate' } }
      rows().push({ created_at: new Date().toISOString(), ...payload })
      return { data: null, error: null }
    }
    if (op === 'upsert') {
      const index = rows().findIndex((row) => row[KEYS[table]] === payload[KEYS[table]])
      if (index >= 0) rows()[index] = { ...rows()[index], ...payload }
      else rows().push({ created_at: new Date().toISOString(), ...payload })
      return { data: null, error: null }
    }
    if (op === 'update') { matching.forEach((row) => Object.assign(row, payload)); return { data: null, error: null } }
    if (op === 'delete') { store.tables[table] = rows().filter((row) => !matching.includes(row)); return { data: null, error: null } }
    return { data: matching, error: null }
  }
  const api: Record<string, unknown> = {
    select: () => api,
    insert: (value: Row) => { op = 'insert'; payload = value; return api },
    upsert: (value: Row) => { op = 'upsert'; payload = value; return api },
    update: (value: Row) => { op = 'update'; payload = value; return api },
    delete: () => { op = 'delete'; return api },
    eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return api },
    lt: (column: string, value: string) => { filters.push((row) => String(row[column]) < value); return api },
    maybeSingle: async () => { const { data, error } = run(); return { data: Array.isArray(data) ? (data[0] ?? null) : null, error } },
    then: (resolve: (value: unknown) => unknown) => resolve(run()),
  }
  return api
}

export function createClient(_url: string, _key: string, options?: { global?: { headers?: Record<string, string> } }) {
  const authorization = options?.global?.headers?.Authorization ?? ''
  return {
    auth: { getUser: async () => (store.users[authorization] ? { data: { user: { id: store.users[authorization] } }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } }) },
    rpc: async () => ({ data: store.rateLimitOk, error: null }),
    from: (table: string) => builder(table),
  }
}
