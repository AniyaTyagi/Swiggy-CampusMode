-- Server-side storage for the optional, read-only Swiggy MCP connection.
-- Tokens are encrypted by the Edge Function (AES-256-GCM) before they are written here.
-- RLS is enabled with NO policies and all client privileges are revoked: only the service role
-- (the swiggy-mcp Edge Function) can read or write these tables, never the browser.

create table if not exists public.swiggy_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  client_id text not null,
  client_secret_enc text,
  access_token_enc text not null,
  refresh_token_enc text,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.swiggy_oauth_sessions (
  state text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  code_verifier_enc text not null,
  client_id text not null,
  client_secret_enc text,
  redirect_uri text not null,
  created_at timestamptz not null default now()
);

create index if not exists swiggy_oauth_sessions_created_at_idx on public.swiggy_oauth_sessions (created_at);

alter table public.swiggy_connections enable row level security;
alter table public.swiggy_oauth_sessions enable row level security;

revoke all on public.swiggy_connections from anon, authenticated;
revoke all on public.swiggy_oauth_sessions from anon, authenticated;
