-- Hardening from the Sonder v1 code review:
-- 1. Deck resume index can grow past 19 after fresh replacement ideas.
-- 2. Reminder processing needs an atomic claim state and a terminal failure state.
-- 3. Domain finality and one-per-day invariants are enforced in the database so
--    authenticated clients cannot bypass server mutations.
-- 4. Onboarding completion timestamps are immutable once set.

-- ---------------------------------------------------------------------------
-- Deck resume position: non-negative, no stale upper bound of 19.
-- ---------------------------------------------------------------------------
alter table public.decks
  drop constraint if exists decks_last_viewed_index_check;

alter table public.decks
  add constraint decks_last_viewed_index_check check (last_viewed_index >= 0);

-- Fresh replacement Content Ideas can be appended past position 19.
alter table public.idea_cards
  drop constraint if exists idea_cards_position_check;

alter table public.idea_cards
  add constraint idea_cards_position_check check (position >= 0);

-- ---------------------------------------------------------------------------
-- Reminder lifecycle: pending -> processing -> sent | cancelled | failed.
-- Transient delivery failures return processing -> pending for a later retry.
-- ---------------------------------------------------------------------------
alter table public.commitment_reminders
  drop constraint if exists commitment_reminders_status_check;

alter table public.commitment_reminders
  add constraint commitment_reminders_status_check check (
    status in ('pending', 'processing', 'sent', 'cancelled', 'failed')
  );

-- ---------------------------------------------------------------------------
-- Profiles: once onboarding completes, its timestamps and history boundary
-- cannot be rewritten or cleared by a client update.
-- ---------------------------------------------------------------------------
create or replace function public.prevent_onboarding_reset()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.onboarded_at is not null and (
    new.onboarded_at is distinct from old.onboarded_at
    or new.onboarded_local_day is distinct from old.onboarded_local_day
  ) then
    raise exception 'Onboarding completion cannot be changed.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_preserve_onboarding on public.profiles;
create trigger profiles_preserve_onboarding
  before update on public.profiles
  for each row execute function public.prevent_onboarding_reset();

-- ---------------------------------------------------------------------------
-- Commitments: resolved Commitments and finalized Days are immutable.
-- ---------------------------------------------------------------------------
create or replace function public.prevent_finalized_commitment_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status <> 'active' then
    if tg_op = 'DELETE' then
      raise exception 'Resolved Commitments cannot be modified or deleted.'
        using errcode = '23514';
    end if;
    -- Resolution writes the Commitment before the Day Outcome. If that final
    -- insert fails, the server is allowed to restore the still-unresolved row
    -- back to active only while no Day Outcome exists for that Local Day.
    if new.status = 'active'
       and old.status in ('published', 'skipped')
       and not exists (
         select 1
         from public.day_outcomes d
         where d.creator_id = old.creator_id
           and d.local_day = old.local_day
       ) then
      return new;
    end if;
    if new is distinct from old then
      raise exception 'Resolved Commitments cannot be modified or deleted.'
        using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists commitments_preserve_finality on public.commitments;
create trigger commitments_preserve_finality
  before update or delete on public.commitments
  for each row execute function public.prevent_finalized_commitment_change();

-- ---------------------------------------------------------------------------
-- Day Outcomes: finalized outcomes are immutable.
-- ---------------------------------------------------------------------------
create or replace function public.prevent_day_outcome_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Finalized Day Outcomes cannot be modified or deleted.'
    using errcode = '23514';
end;
$$;

drop trigger if exists day_outcomes_preserve_finality on public.day_outcomes;
create trigger day_outcomes_preserve_finality
  before update or delete on public.day_outcomes
  for each row execute function public.prevent_day_outcome_change();

-- ---------------------------------------------------------------------------
-- One-per-day across Commitments and Day Outcomes.
-- A Day cannot gain a Commitment after a Day Outcome exists, and a Day with
-- an open Commitment cannot gain a Skipped Day Outcome. Resolution outcomes
-- reference the resolved Commitment (status <> 'active') and remain valid.
-- ---------------------------------------------------------------------------
create or replace function public.prevent_commitment_on_resolved_day()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.day_outcomes d
    where d.creator_id = new.creator_id
      and d.local_day = new.local_day
  ) then
    raise exception 'This Local Day is already resolved.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists commitments_single_per_day on public.commitments;
create trigger commitments_single_per_day
  before insert on public.commitments
  for each row execute function public.prevent_commitment_on_resolved_day();

create or replace function public.prevent_outcome_with_open_commitment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1
    from public.commitments c
    where c.creator_id = new.creator_id
      and c.local_day = new.local_day
      and (
        c.id is distinct from new.commitment_id
        or c.status = 'active'
      )
  ) then
    raise exception 'This Local Day has an open Commitment or conflicting Commitment.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists day_outcomes_single_per_day on public.day_outcomes;
create trigger day_outcomes_single_per_day
  before insert on public.day_outcomes
  for each row execute function public.prevent_outcome_with_open_commitment();

-- Deleting a Deck that owns a Commitment would cascade away Commitment data.
create or replace function public.prevent_deck_with_commitment_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if exists (
    select 1 from public.commitments c where c.deck_id = old.id
  ) then
    raise exception 'A Deck with a Commitment cannot be deleted.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists decks_preserve_commitments on public.decks;
create trigger decks_preserve_commitments
  before delete on public.decks
  for each row execute function public.prevent_deck_with_commitment_delete();
