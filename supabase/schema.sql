-- ThunderPick picklists table.
-- Run once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.

create table if not exists public.picklists (
    id uuid primary key default gen_random_uuid(),
    name text not null check (char_length(name) between 1 and 200),
    data jsonb not null default '[]'::jsonb,
    fields jsonb not null default '[]'::jsonb,
    sort_order text not null default 'Picklist Order',
    sort_direction text not null default 'asc' check (sort_direction in ('asc', 'desc')),
    computed_columns jsonb not null default '[]'::jsonb,
    version integer not null default 1,
    team_count integer generated always as (jsonb_array_length(data)) stored,
    field_count integer generated always as (jsonb_array_length(fields)) stored,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Picklist names are unique (case-insensitive).
create unique index if not exists picklists_name_unique on public.picklists (lower(name));
create index if not exists picklists_updated_at_idx on public.picklists (updated_at desc);

-- Row Level Security on with no policies: the public anon key cannot read or write.
-- The app accesses this table only from its server (Next.js API routes) using the
-- service-role key, which bypasses RLS.
alter table public.picklists enable row level security;
