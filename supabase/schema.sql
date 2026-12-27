-- Forkwise Supabase Schema (Cross-Device Sync & Shareable Positions)
-- Paste this idempotent script into the Supabase SQL Editor.
-- Contains zero hardcoded secrets; access is enforced via Row Level Security (RLS).

-- Optional extension for UUID generation (enabled by default in Supabase)
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Shared trigger helper to keep updated_at current
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. profiles (per-user preferences & display metadata)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Guest Analyst',
  avatar_url text,
  preferred_board_theme text not null default 'emerald',
  preferred_piece_theme text not null default 'cburnett',
  sound_pack text not null default 'classic',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete
  using (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- 2. shared_positions (public/unlisted shareable position links, optional expiry)
-- ---------------------------------------------------------------------------
create table if not exists public.shared_positions (
  position_id text primary key,
  owner_id text not null default 'anonymous',
  source_type text not null check (source_type in ('image_upload', 'manual_setup')),
  fen text not null,
  piece_placement text not null,
  orientation text not null default 'white' check (orientation in ('white', 'black')),
  side_to_move text not null default 'white' check (side_to_move in ('white', 'black')),
  castling_rights_known boolean not null default false,
  en_passant_known boolean not null default false,
  recognition_confidence real not null default 1.0,
  visibility text not null default 'unlisted' check (visibility in ('public', 'unlisted', 'private')),
  status text not null default 'confirmed' check (status in ('confirmed')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_shared_positions_owner_id
  on public.shared_positions (owner_id);

create index if not exists idx_shared_positions_visibility_created
  on public.shared_positions (visibility, created_at desc);

create index if not exists idx_shared_positions_expires_at
  on public.shared_positions (expires_at)
  where expires_at is not null;

alter table public.shared_positions enable row level security;

-- Public & unlisted positions are readable by anyone as long as they have not expired.
drop policy if exists "shared_positions_select_public" on public.shared_positions;
create policy "shared_positions_select_public"
  on public.shared_positions for select
  using (
    (visibility in ('public', 'unlisted') and (expires_at is null or expires_at > now()))
    or (auth.uid() is not null and owner_id = auth.uid()::text)
  );

-- Allow creating public/unlisted shareable links (including anonymous guests),
-- or private positions when authenticated as the owner.
drop policy if exists "shared_positions_insert" on public.shared_positions;
create policy "shared_positions_insert"
  on public.shared_positions for insert
  with check (
    visibility in ('public', 'unlisted')
    or (auth.uid() is not null and owner_id = auth.uid()::text)
  );

drop policy if exists "shared_positions_update_own" on public.shared_positions;
create policy "shared_positions_update_own"
  on public.shared_positions for update
  using (auth.uid() is not null and owner_id = auth.uid()::text)
  with check (auth.uid() is not null and owner_id = auth.uid()::text);

drop policy if exists "shared_positions_delete_own" on public.shared_positions;
create policy "shared_positions_delete_own"
  on public.shared_positions for delete
  using (auth.uid() is not null and owner_id = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- 3. saved_games (per-user cross-device game history)
-- ---------------------------------------------------------------------------
create table if not exists public.saved_games (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  pgn text not null,
  fen text,
  white_name text not null default 'White',
  black_name text not null default 'Black',
  result text not null default '*',
  reason text,
  time_control text,
  accuracy_white real,
  accuracy_black real,
  metadata jsonb not null default '{}'::jsonb,
  played_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_games_user_played
  on public.saved_games (user_id, played_at desc);

drop trigger if exists trg_saved_games_updated_at on public.saved_games;
create trigger trg_saved_games_updated_at
  before update on public.saved_games
  for each row execute function public.set_updated_at();

alter table public.saved_games enable row level security;

drop policy if exists "saved_games_select_own" on public.saved_games;
create policy "saved_games_select_own"
  on public.saved_games for select
  using (auth.uid() = user_id);

drop policy if exists "saved_games_insert_own" on public.saved_games;
create policy "saved_games_insert_own"
  on public.saved_games for insert
  with check (auth.uid() = user_id);

drop policy if exists "saved_games_update_own" on public.saved_games;
create policy "saved_games_update_own"
  on public.saved_games for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "saved_games_delete_own" on public.saved_games;
create policy "saved_games_delete_own"
  on public.saved_games for delete
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. mistake_cards (per-user Leitner spaced-repetition queue)
-- ---------------------------------------------------------------------------
create table if not exists public.mistake_cards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  game_id text not null,
  ply integer not null,
  fen text not null,
  move_san text not null,
  best_move_san text not null,
  best_move_uci text,
  classification text not null check (classification in ('blunder', 'mistake', 'inaccuracy')),
  eval_drop_cp integer,
  interval_days integer not null default 1 check (interval_days >= 1),
  reps integer not null default 0 check (reps >= 0),
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_mistake_cards_user_due
  on public.mistake_cards (user_id, due_at asc);

create index if not exists idx_mistake_cards_user_game
  on public.mistake_cards (user_id, game_id);

drop trigger if exists trg_mistake_cards_updated_at on public.mistake_cards;
create trigger trg_mistake_cards_updated_at
  before update on public.mistake_cards
  for each row execute function public.set_updated_at();

alter table public.mistake_cards enable row level security;

drop policy if exists "mistake_cards_select_own" on public.mistake_cards;
create policy "mistake_cards_select_own"
  on public.mistake_cards for select
  using (auth.uid() = user_id);

drop policy if exists "mistake_cards_insert_own" on public.mistake_cards;
create policy "mistake_cards_insert_own"
  on public.mistake_cards for insert
  with check (auth.uid() = user_id);

drop policy if exists "mistake_cards_update_own" on public.mistake_cards;
create policy "mistake_cards_update_own"
  on public.mistake_cards for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "mistake_cards_delete_own" on public.mistake_cards;
create policy "mistake_cards_delete_own"
  on public.mistake_cards for delete
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 5. repertoire_lines (per-user White & Black opening repertoire)
-- ---------------------------------------------------------------------------
create table if not exists public.repertoire_lines (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  color text not null check (color in ('w', 'b')),
  eco text,
  name text not null,
  fen text not null,
  move_san text not null,
  move_uci text not null,
  attempts integer not null default 0 check (attempts >= 0),
  correct integer not null default 0 check (correct >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_repertoire_lines_user_color
  on public.repertoire_lines (user_id, color);

create index if not exists idx_repertoire_lines_user_fen
  on public.repertoire_lines (user_id, fen);

drop trigger if exists trg_repertoire_lines_updated_at on public.repertoire_lines;
create trigger trg_repertoire_lines_updated_at
  before update on public.repertoire_lines
  for each row execute function public.set_updated_at();

alter table public.repertoire_lines enable row level security;

drop policy if exists "repertoire_lines_select_own" on public.repertoire_lines;
create policy "repertoire_lines_select_own"
  on public.repertoire_lines for select
  using (auth.uid() = user_id);

drop policy if exists "repertoire_lines_insert_own" on public.repertoire_lines;
create policy "repertoire_lines_insert_own"
  on public.repertoire_lines for insert
  with check (auth.uid() = user_id);

drop policy if exists "repertoire_lines_update_own" on public.repertoire_lines;
create policy "repertoire_lines_update_own"
  on public.repertoire_lines for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "repertoire_lines_delete_own" on public.repertoire_lines;
create policy "repertoire_lines_delete_own"
  on public.repertoire_lines for delete
  using (auth.uid() = user_id);
