import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'

const publicEnvSchema = z.object({
  VITE_SUPABASE_URL: z.string().url().optional(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1).optional(),
})

const parsedEnv = publicEnvSchema.safeParse({
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL || undefined,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY || undefined,
})

export const configError = !parsedEnv.success
  ? parsedEnv.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
  : Boolean(parsedEnv.data.VITE_SUPABASE_URL) !== Boolean(parsedEnv.data.VITE_SUPABASE_ANON_KEY)
    ? 'Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, or leave both unset for local demo mode.'
    : null

const supabaseUrl = parsedEnv.success ? parsedEnv.data.VITE_SUPABASE_URL : undefined
const supabaseAnonKey = parsedEnv.success ? parsedEnv.data.VITE_SUPABASE_ANON_KEY : undefined

export const supabase = !configError && supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null

export const isSupabaseConfigured = supabase !== null
