-- Run this in the Supabase SQL editor

create table if not exists sessions (
  id          text primary key not null,
  name        text not null,
  scenario    text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists session_constraints (
  id              text primary key not null,
  session_id      text not null references sessions(id) on delete cascade,
  constraint_tag  text not null
);

create table if not exists teams (
  id           text primary key not null,
  session_id   text not null references sessions(id) on delete cascade,
  player_name  text not null,
  team_number  integer not null check (team_number between 1 and 3)
);

create table if not exists picks (
  id           text primary key not null,
  team_id      text not null references teams(id) on delete cascade,
  player_name  text not null,
  position     text not null
);

create table if not exists verdicts (
  id              text primary key not null,
  session_id      text not null references sessions(id) on delete cascade,
  winner_team_id  text not null references teams(id),
  report_json     jsonb not null
);

create index if not exists idx_session_constraints_session_id on session_constraints(session_id);
create index if not exists idx_teams_session_id on teams(session_id);
create index if not exists idx_picks_team_id on picks(team_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'picks_team_position_unique') then
    alter table picks add constraint picks_team_position_unique unique (team_id, position);
  end if;
end $$;
create index if not exists idx_verdicts_session_id on verdicts(session_id);

-- ── Multi-formation migration ─────────────────────────────────────────────────

-- picks: add slot_index (0-10), swap unique key from position to slot_index
alter table picks add column if not exists slot_index integer;

-- Backfill slot_index for existing 4-3-3 data
update picks set slot_index = case position
  when 'GK'  then 0
  when 'LB'  then 1
  when 'CB1' then 2
  when 'CB2' then 3
  when 'RB'  then 4
  when 'CM1' then 5
  when 'CM2' then 6
  when 'CM3' then 7
  when 'LW'  then 8
  when 'ST'  then 9
  when 'RW'  then 10
  else 0
end
where slot_index is null;

-- Drop old constraint, add new one
alter table picks drop constraint if exists picks_team_position_unique;
alter table picks add constraint picks_team_slot_unique unique (team_id, slot_index);

-- teams: formation columns
alter table teams add column if not exists primary_formation text not null default '4-3-3';
alter table teams add column if not exists alternate_formation text;
alter table teams add column if not exists active_formation text not null default '4-3-3';

-- Enable RLS on all tables
alter table sessions enable row level security;
alter table session_constraints enable row level security;
alter table teams enable row level security;
alter table picks enable row level security;
alter table verdicts enable row level security;

-- Allow full access via anon key (this is a local friends app, not multi-tenant)
do $$ begin
  if not exists (select 1 from pg_policies where policyname = 'anon full access' and tablename = 'sessions') then
    create policy "anon full access" on sessions for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where policyname = 'anon full access' and tablename = 'session_constraints') then
    create policy "anon full access" on session_constraints for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where policyname = 'anon full access' and tablename = 'teams') then
    create policy "anon full access" on teams for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where policyname = 'anon full access' and tablename = 'picks') then
    create policy "anon full access" on picks for all to anon using (true) with check (true);
  end if;
  if not exists (select 1 from pg_policies where policyname = 'anon full access' and tablename = 'verdicts') then
    create policy "anon full access" on verdicts for all to anon using (true) with check (true);
  end if;
end $$;
