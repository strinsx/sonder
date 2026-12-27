-- Sonder v1 initial schema, constraints, Row Level Security, and pgvector index.
-- Every table is scoped to the owning Creator through auth.uid().

create extension if not exists vector;

-- ---------------------------------------------------------------------------
-- Creator profiles (id is the Supabase Auth user id)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text,
  language text not null default 'match_answers' check (
    language in (
      'match_answers',
      'English',
      'Spanish',
      'French',
      'German',
      'Portuguese',
      'Italian',
      'Japanese',
      'Hindi',
      'Arabic',
      'Chinese (Simplified)'
    )
  ),
  answers jsonb not null default
    '{"q1":"","q2":"","q3":"","q4":"","platforms":[],"otherPlatform":"","goal":"","notes":""}'::jsonb
    check (jsonb_typeof(answers) = 'object'),
  weekly_quota integer check (
    weekly_quota is null or weekly_quota between 1 and 7
  ),
  onboarded_at timestamptz,
  onboarded_local_day date,
  timezone text,
  reminders_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Content Directions
-- ---------------------------------------------------------------------------
create table public.content_directions (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  description text not null check (length(btrim(description)) > 0),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  retired_at timestamptz
);

create index content_directions_creator_status_idx
  on public.content_directions (creator_id, status);

-- ---------------------------------------------------------------------------
-- Daily Decks (one per Creator per Local Day)
-- ---------------------------------------------------------------------------
create table public.decks (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  local_day date not null,
  timezone text not null check (length(btrim(timezone)) > 0),
  last_viewed_index integer not null default 0 check (
    last_viewed_index >= 0 and last_viewed_index < 20
  ),
  generated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique (creator_id, local_day)
);

create index decks_creator_local_day_idx
  on public.decks (creator_id, local_day);

-- ---------------------------------------------------------------------------
-- Content Ideas (cards in a Deck)
-- ---------------------------------------------------------------------------
create table public.idea_cards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.decks (id) on delete cascade,
  creator_id uuid not null references auth.users (id) on delete cascade,
  direction_id uuid not null references public.content_directions (id) on delete restrict,
  direction_name text not null check (length(btrim(direction_name)) > 0),
  hook text not null check (length(btrim(hook)) > 0),
  angle text not null check (length(btrim(angle)) > 0),
  format text not null check (
    format in (
      'Short video',
      'Carousel',
      'Single image',
      'Thread',
      'Long-form post',
      'Story',
      'Article'
    )
  ),
  platform text not null check (length(btrim(platform)) > 0),
  position integer not null check (position >= 0 and position < 20),
  embedding vector(768),
  state text not null default 'available' check (
    state in (
      'available',
      'locked',
      'published',
      'skipped',
      'missed',
      'rejected'
    )
  ),
  is_fresh boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (deck_id, position)
);

create index idea_cards_creator_state_idx
  on public.idea_cards (creator_id, state);
create index idea_cards_deck_position_idx
  on public.idea_cards (deck_id, position);
create index idea_cards_direction_idx
  on public.idea_cards (direction_id);

-- Approximate nearest-neighbor index for embedding dedupe.
create index idea_cards_embedding_hnsw_idx
  on public.idea_cards using hnsw (embedding vector_cosine_ops);

-- ---------------------------------------------------------------------------
-- Commitments (one per Creator per Local Day)
-- ---------------------------------------------------------------------------
create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  deck_id uuid not null references public.decks (id) on delete cascade,
  local_day date not null,
  idea_card_id uuid not null references public.idea_cards (id) on delete restrict,
  direction_id uuid not null references public.content_directions (id) on delete restrict,
  idea_snapshot jsonb not null check (jsonb_typeof(idea_snapshot) = 'object'),
  direction_snapshot jsonb not null check (jsonb_typeof(direction_snapshot) = 'object'),
  locked_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  status text not null default 'active' check (
    status in ('active', 'published', 'skipped', 'missed')
  ),
  resolved_at timestamptz,
  publish_note_or_link text,
  three_hour_reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (creator_id, local_day)
);

create index commitments_creator_local_day_idx
  on public.commitments (creator_id, local_day);
create index commitments_creator_status_idx
  on public.commitments (creator_id, status);
create index commitments_deadline_idx
  on public.commitments (deadline_at)
  where status = 'active';

-- ---------------------------------------------------------------------------
-- Local Day outcomes (one per Creator per Local Day)
-- ---------------------------------------------------------------------------
create table public.day_outcomes (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  local_day date not null,
  outcome text not null check (outcome in ('published', 'skipped', 'missed')),
  outcome_at timestamptz not null,
  commitment_id uuid references public.commitments (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (creator_id, local_day)
);

create index day_outcomes_creator_local_day_idx
  on public.day_outcomes (creator_id, local_day);

-- ---------------------------------------------------------------------------
-- Reject events (events, not day outcomes)
-- ---------------------------------------------------------------------------
create table public.rejection_events (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  commitment_id uuid not null references public.commitments (id) on delete cascade,
  rejected_card_id uuid not null references public.idea_cards (id) on delete restrict,
  replacement_card_id uuid not null references public.idea_cards (id) on delete restrict,
  rejected_idea_snapshot jsonb not null
    check (jsonb_typeof(rejected_idea_snapshot) = 'object'),
  created_at timestamptz not null default now()
);

create index rejection_events_creator_commitment_idx
  on public.rejection_events (creator_id, commitment_id);

-- ---------------------------------------------------------------------------
-- Web push subscriptions
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null check (length(btrim(endpoint)) > 0),
  keys jsonb not null check (jsonb_typeof(keys) = 'object'),
  created_at timestamptz not null default now(),
  unique (creator_id, endpoint)
);

create index push_subscriptions_creator_idx
  on public.push_subscriptions (creator_id);

-- ---------------------------------------------------------------------------
-- Row Level Security: every row is scoped to auth.uid()
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.content_directions enable row level security;
alter table public.decks enable row level security;
alter table public.idea_cards enable row level security;
alter table public.commitments enable row level security;
alter table public.day_outcomes enable row level security;
alter table public.rejection_events enable row level security;
alter table public.push_subscriptions enable row level security;

-- Profiles: id = auth.uid()
create policy profiles_select_own
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

create policy profiles_insert_own
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

create policy profiles_update_own
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy profiles_delete_own
  on public.profiles for delete
  to authenticated
  using (id = auth.uid());

-- Content Directions
create policy content_directions_select_own
  on public.content_directions for select
  to authenticated
  using (creator_id = auth.uid());

create policy content_directions_insert_own
  on public.content_directions for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy content_directions_update_own
  on public.content_directions for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy content_directions_delete_own
  on public.content_directions for delete
  to authenticated
  using (creator_id = auth.uid());

-- Decks
create policy decks_select_own
  on public.decks for select
  to authenticated
  using (creator_id = auth.uid());

create policy decks_insert_own
  on public.decks for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy decks_update_own
  on public.decks for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy decks_delete_own
  on public.decks for delete
  to authenticated
  using (creator_id = auth.uid());

-- Content Ideas
create policy idea_cards_select_own
  on public.idea_cards for select
  to authenticated
  using (creator_id = auth.uid());

create policy idea_cards_insert_own
  on public.idea_cards for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy idea_cards_update_own
  on public.idea_cards for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy idea_cards_delete_own
  on public.idea_cards for delete
  to authenticated
  using (creator_id = auth.uid());

-- Commitments
create policy commitments_select_own
  on public.commitments for select
  to authenticated
  using (creator_id = auth.uid());

create policy commitments_insert_own
  on public.commitments for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy commitments_update_own
  on public.commitments for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy commitments_delete_own
  on public.commitments for delete
  to authenticated
  using (creator_id = auth.uid());

-- Day outcomes
create policy day_outcomes_select_own
  on public.day_outcomes for select
  to authenticated
  using (creator_id = auth.uid());

create policy day_outcomes_insert_own
  on public.day_outcomes for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy day_outcomes_update_own
  on public.day_outcomes for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy day_outcomes_delete_own
  on public.day_outcomes for delete
  to authenticated
  using (creator_id = auth.uid());

-- Rejection events
create policy rejection_events_select_own
  on public.rejection_events for select
  to authenticated
  using (creator_id = auth.uid());

create policy rejection_events_insert_own
  on public.rejection_events for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy rejection_events_update_own
  on public.rejection_events for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy rejection_events_delete_own
  on public.rejection_events for delete
  to authenticated
  using (creator_id = auth.uid());

-- Push subscriptions
create policy push_subscriptions_select_own
  on public.push_subscriptions for select
  to authenticated
  using (creator_id = auth.uid());

create policy push_subscriptions_insert_own
  on public.push_subscriptions for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy push_subscriptions_update_own
  on public.push_subscriptions for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy push_subscriptions_delete_own
  on public.push_subscriptions for delete
  to authenticated
  using (creator_id = auth.uid());

-- Explicit table privileges for authenticated clients; RLS still filters rows.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles,
  public.content_directions,
  public.decks,
  public.idea_cards,
  public.commitments,
  public.day_outcomes,
  public.rejection_events,
  public.push_subscriptions
to authenticated;
