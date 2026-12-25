-- Persistent reminder schedule per Commitment. Each Commitment has one start
-- reminder and one three-hour reminder; unique (commitment_id, kind) makes
-- scheduling idempotent across cron runs and server instances.
create table public.commitment_reminders (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,
  commitment_id uuid not null references public.commitments (id) on delete cascade,
  kind text not null check (kind in ('start', 'three_hour')),
  due_at timestamptz not null,
  status text not null default 'pending' check (
    status in ('pending', 'sent', 'cancelled')
  ),
  sent_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (commitment_id, kind)
);

create index commitment_reminders_creator_status_due_idx
  on public.commitment_reminders (creator_id, status, due_at);
create index commitment_reminders_commitment_idx
  on public.commitment_reminders (commitment_id);

alter table public.commitment_reminders enable row level security;

create policy commitment_reminders_select_own
  on public.commitment_reminders for select
  to authenticated
  using (creator_id = auth.uid());

create policy commitment_reminders_insert_own
  on public.commitment_reminders for insert
  to authenticated
  with check (creator_id = auth.uid());

create policy commitment_reminders_update_own
  on public.commitment_reminders for update
  to authenticated
  using (creator_id = auth.uid())
  with check (creator_id = auth.uid());

create policy commitment_reminders_delete_own
  on public.commitment_reminders for delete
  to authenticated
  using (creator_id = auth.uid());

grant select, insert, update, delete on public.commitment_reminders
  to authenticated;
