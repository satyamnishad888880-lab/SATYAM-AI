-- SATYAM-owned passwordless identity, OTP and session storage.
-- Repository migration only: do not apply to production without explicit approval.
-- Legacy UUIDs are preserved; public.users becomes the canonical identity registry.

create table if not exists public.users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    email_verified_at timestamptz default now(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint users_email_normalized check (email = lower(trim(email)))
);
alter table public.users alter column email_verified_at drop not null;

do $
begin
  if not exists (select 1 from public.world_floors where floor_number = 1) then
    raise exception 'Required default world floor 1 is missing; aborting user provisioning migration';
  end if;
end;
$;

-- Install canonical provisioning before importing legacy users, so imported and
-- future SATYAM users receive the same idempotent baseline rows.
create or replace function public.provision_satyam_user_defaults()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $
declare
  v_base_name text;
  v_username text;
  v_display_name text;
begin
  v_display_name := left(coalesce(nullif(split_part(new.email, '@', 1), ''), 'Adventurer'), 64);
  -- username is UNIQUE; append a UUID-derived suffix to avoid collisions for
  -- different email domains sharing the same local-part.
  v_base_name := left(v_display_name, 23);
  v_username := v_base_name || '_' || left(replace(new.id::text, '-', ''), 8);

  insert into public.player_profiles (user_id, username, display_name)
  values (new.id, v_username, v_display_name) on conflict (user_id) do nothing;

  insert into public.player_preferences (user_id)
  values (new.id) on conflict (user_id) do nothing;

  -- Preserve the established signup baseline. The 6,000-coin grant is created
  -- once with the currency row; ON CONFLICT prevents repeat signup grants.
  insert into public.player_currencies (user_id, coins, diamonds)
  values (new.id, 6000, 0) on conflict (user_id) do nothing;

  insert into public.player_progress (user_id)
  values (new.id) on conflict (user_id) do nothing;

  insert into public.player_houses (user_id)
  values (new.id) on conflict (user_id) do nothing;

  insert into public.player_characters (user_id, character_name)
  values (new.id, 'Adventurer') on conflict (user_id) do nothing;

  -- Keep the existing first-floor default used by the legacy signup trigger.
  insert into public.player_floor_progress (user_id, floor_number)
  values (new.id, 1) on conflict (user_id, floor_number) do nothing;

  -- creator_profiles is intentionally lazy/feature-triggered, not signup-mandatory.
  -- player_homes is a separate table and is not conflated with player_houses.
  return new;
end;
$$;

drop trigger if exists trg_provision_satyam_user_defaults on public.users;
create trigger trg_provision_satyam_user_defaults
after insert on public.users
for each row execute function public.provision_satyam_user_defaults();

-- Fail closed if the same normalized email already maps to a different UUID.
do $$
declare
  v_auth_id uuid;
  v_public_id uuid;
  v_email text;
begin
  select a.id, u.id, lower(trim(a.email))
    into v_auth_id, v_public_id, v_email
    from auth.users a
    join public.users u on u.email = lower(trim(a.email))
   where a.email is not null
     and trim(a.email) <> ''
     and a.id <> u.id
   limit 1;

  if found then
    raise exception 'Legacy email/UUID conflict for %. auth.users id % differs from public.users id %',
      v_email, v_auth_id, v_public_id;
  end if;
end;
$$;

-- Import verified status faithfully: an unconfirmed legacy email remains unverified.
insert into public.users (id, email, email_verified_at, created_at)
select id, lower(trim(email)), email_confirmed_at, created_at
from auth.users
where email is not null and trim(email) <> ''
on conflict (email) do update
  set email = excluded.email
  where public.users.id = excluded.id;

-- Catch a conflicting row introduced between the preflight and import.
do $$
begin
  if exists (
    select 1
      from auth.users a
      left join public.users u on u.email = lower(trim(a.email))
     where a.email is not null
       and trim(a.email) <> ''
       and u.id is distinct from a.id
  ) then
    raise exception 'Legacy import did not preserve every auth.users UUID; aborting FK repoint';
  end if;
end;
$$;

create table if not exists public.otp_codes (
    email text primary key,
    code_salt text not null,
    code_hash text not null,
    expires_at timestamptz not null,
    attempts integer not null default 0 check (attempts >= 0),
    consumed_at timestamptz,
    created_at timestamptz not null default now(),
    request_ip inet
);

create table if not exists public.sessions (
    session_id uuid primary key,
    user_id uuid not null references public.users(id) on delete cascade,
    expires_at timestamptz not null,
    revoked_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists sessions_user_id_idx on public.sessions(user_id);
create index if not exists sessions_active_expiry_idx on public.sessions(expires_at) where revoked_at is null;

-- Preflight all 22 public foreign keys before changing any constraint. This
-- includes home_furniture.owner_id and player_guilds.leader_id.
do $$
declare
  fk record;
  v_column text;
  v_missing bigint;
  v_count integer := 0;
begin
  for fk in
    select conrelid, conname, conkey
      from pg_catalog.pg_constraint
     where contype = 'f'
       and confrelid = 'auth.users'::regclass
       and connamespace = 'public'::regnamespace
  loop
    v_count := v_count + 1;
    if array_length(fk.conkey, 1) <> 1 then
      raise exception 'Unsupported multi-column auth.users FK: %.%', fk.conrelid::regclass, fk.conname;
    end if;

    select a.attname into v_column
      from pg_catalog.pg_attribute a
     where a.attrelid = fk.conrelid and a.attnum = fk.conkey[1];

    execute format(
      'select count(*) from %s child left join public.users parent on parent.id = child.%I where child.%I is not null and parent.id is null',
      fk.conrelid::regclass, v_column, v_column
    ) into v_missing;

    if v_missing > 0 then
      raise exception 'Cannot repoint FK %.%: % child UUID(s) have no public.users parent',
        fk.conrelid::regclass, fk.conname, v_missing;
    end if;
  end loop;

  if v_count <> 22 then
    raise exception 'Expected exactly 22 public FKs to auth.users before repoint; found %', v_count;
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
     where conrelid = 'public.home_furniture'::regclass
       and conname = 'home_furniture_owner_id_fkey'
       and confrelid = 'auth.users'::regclass
  ) then
    raise exception 'Expected home_furniture.owner_id FK to auth.users was not found';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
     where conrelid = 'public.player_guilds'::regclass
       and conname = 'player_guilds_leader_id_fkey'
       and confrelid = 'auth.users'::regclass
       and confdeltype = 'a'
  ) then
    raise exception 'Expected player_guilds.leader_id FK with NO ACTION was not found';
  end if;

  if (select count(*) from pg_catalog.pg_constraint
       where contype = 'f'
         and confrelid = 'auth.users'::regclass
         and connamespace = 'public'::regnamespace
         and confdeltype = 'c') <> 21 then
    raise exception 'Expected exactly 21 CASCADE auth.users FKs before repoint';
  end if;
end;
$;

-- Repoint each FK while asserting the original delete/update/match and
-- deferrability semantics survive. In particular, player_guilds.leader_id
-- retains NO ACTION (confdeltype = 'a'), while the other 21 retain CASCADE.
do $$
declare
  fk record;
  v_definition text;
  v_after record;
begin
  for fk in
    select conrelid, conname, oid, confdeltype, confupdtype,
           confmatchtype, condeferrable, condeferred, convalidated
      from pg_catalog.pg_constraint
     where contype = 'f'
       and confrelid = 'auth.users'::regclass
       and connamespace = 'public'::regnamespace
  loop
    v_definition := replace(
      pg_catalog.pg_get_constraintdef(fk.oid),
      'REFERENCES auth.users(id)',
      'REFERENCES public.users(id)'
    );
    if v_definition = pg_catalog.pg_get_constraintdef(fk.oid) then
      raise exception 'Could not safely rewrite FK %.%', fk.conrelid::regclass, fk.conname;
    end if;

    execute format('alter table %s drop constraint %I', fk.conrelid::regclass, fk.conname);
    execute format('alter table %s add constraint %I %s', fk.conrelid::regclass, fk.conname, v_definition);

    select confdeltype, confupdtype, confmatchtype, condeferrable, condeferred, convalidated
      into v_after
      from pg_catalog.pg_constraint
     where conrelid = fk.conrelid and conname = fk.conname;

    if not found
       or v_after.confdeltype is distinct from fk.confdeltype
       or v_after.confupdtype is distinct from fk.confupdtype
       or v_after.confmatchtype is distinct from fk.confmatchtype
       or v_after.condeferrable is distinct from fk.condeferrable
       or v_after.condeferred is distinct from fk.condeferred
       or v_after.convalidated is distinct from fk.convalidated then
      raise exception 'FK semantics changed while repointing %.%', fk.conrelid::regclass, fk.conname;
    end if;
  end loop;
end;
$$;

do $
begin
  if exists (
    select 1 from pg_catalog.pg_constraint
     where contype = 'f'
       and confrelid = 'auth.users'::regclass
       and connamespace = 'public'::regnamespace
  ) then
    raise exception 'At least one public FK still references auth.users after repoint';
  end if;
end;
$;

-- Backfill any public.users rows that existed before this migration. Every
-- insert is idempotent and preserves existing profile/game state.
insert into public.player_profiles (user_id)
select id from public.users on conflict (user_id) do nothing;
insert into public.player_preferences (user_id)
select id from public.users on conflict (user_id) do nothing;
insert into public.player_currencies (user_id, coins, diamonds)
select id, 6000, 0 from public.users on conflict (user_id) do nothing;
insert into public.player_progress (user_id)
select id from public.users on conflict (user_id) do nothing;
insert into public.player_houses (user_id)
select id from public.users on conflict (user_id) do nothing;
insert into public.player_characters (user_id, character_name)
select id, 'Adventurer' from public.users on conflict (user_id) do nothing;
insert into public.player_floor_progress (user_id, floor_number)
select id, 1 from public.users on conflict (user_id, floor_number) do nothing;

-- Retire the five legacy Supabase Auth signup hooks. The custom SATYAM users
-- trigger above is now the single canonical provisioning path. Functions are
-- retained for audit/rollback; only their auth.users triggers are removed.
drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_created_satworld on auth.users;
drop trigger if exists on_auth_user_created_satyam on auth.users;
drop trigger if exists on_auth_user_created_satyam_character on auth.users;
drop trigger if exists on_auth_user_created_satyam_preferences on auth.users;

alter table public.users enable row level security;
alter table public.otp_codes enable row level security;
alter table public.sessions enable row level security;
revoke all on public.users, public.otp_codes, public.sessions from anon, authenticated;
grant all on public.users, public.otp_codes, public.sessions to service_role;

create or replace function public.consume_satyam_otp_code(p_email text, p_candidate_hash text)
returns table(result text)
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  v_row public.otp_codes%rowtype;
begin
  select * into v_row
    from public.otp_codes
   where email = lower(trim(p_email))
   for update;

  if not found or v_row.consumed_at is not null or v_row.expires_at <= now() then
    return query select 'invalid'::text;
    return;
  end if;
  if v_row.attempts >= 5 then
    return query select 'locked'::text;
    return;
  end if;
  if v_row.code_hash <> p_candidate_hash then
    update public.otp_codes
       set attempts = attempts + 1
     where email = v_row.email;
    return query select case when v_row.attempts + 1 >= 5 then 'locked' else 'invalid' end;
    return;
  end if;

  update public.otp_codes
     set consumed_at = now()
   where email = v_row.email and consumed_at is null;
  return query select 'verified'::text;
end;
$$;
revoke all on function public.consume_satyam_otp_code(text, text) from public, anon, authenticated;
grant execute on function public.consume_satyam_otp_code(text, text) to service_role;
