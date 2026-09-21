begin;
create table public.games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 240),
  pgn text not null check (char_length(pgn) between 1 and 500000),
  fingerprint text generated always as (md5(pgn)) stored,
  summary jsonb not null default '[]'::jsonb
    check (jsonb_typeof(summary) = 'array' and jsonb_array_length(summary) <= 600 and pg_column_size(summary) < 524288),
  updated_at timestamptz not null default now(),
  unique (user_id, fingerprint)
);
create index games_by_player on public.games (user_id, updated_at desc);
alter table public.games enable row level security;
revoke all on public.games from public, anon, authenticated;
grant select, insert, update, delete on public.games to authenticated;
create policy own_games on public.games for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
commit;
