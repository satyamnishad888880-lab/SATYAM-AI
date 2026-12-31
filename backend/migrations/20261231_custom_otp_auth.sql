-- SATYAM-owned passwordless identity, OTP and session storage.
-- This migration is NOT applied to any live database.
-- One-time legacy import preserves existing account UUIDs/data. New signup/login
-- never reads or writes auth.users after this migration is applied.

create table if not exists public.users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    email_verified_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint users_email_normalized check (email = lower(trim(email)))
);

-- One-time compatibility import for existing accounts only; no runtime auth path uses auth.users.
insert into public.users (id, email, email_verified_at, created_at)
select id, lower(trim(email)), coalesce(email_confirmed_at, created_at), created_at
from auth.users
where email is not null and trim(email) <> ''
on conflict (email) do nothing;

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

-- Repoint existing public game/profile/chat foreign keys to SATYAM-owned users.
do $$
declare c record; definition text;
begin
  for c in
    select conrelid, conname, oid
    from pg_constraint
    where contype = 'f'
      and confrelid = 'auth.users'::regclass
      and connamespace = 'public'::regnamespace
  loop
    definition := replace(pg_get_constraintdef(c.oid), 'REFERENCES auth.users(id)', 'REFERENCES public.users(id)');
    execute format('alter table %s drop constraint %I', c.conrelid::regclass, c.conname);
    execute format('alter table %s add constraint %I %s', c.conrelid::regclass, c.conname, definition);
  end loop;
end $$;

create or replace function public.provision_satyam_user_defaults()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.player_profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  insert into public.player_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
drop trigger if exists trg_provision_satyam_user_defaults on public.users;
create trigger trg_provision_satyam_user_defaults
after insert on public.users
for each row execute function public.provision_satyam_user_defaults();

alter table public.users enable row level security;
alter table public.otp_codes enable row level security;
alter table public.sessions enable row level security;
revoke all on public.users, public.otp_codes, public.sessions from anon, authenticated;
grant all on public.users, public.otp_codes, public.sessions to service_role;

create or replace function public.consume_satyam_otp_code(p_email text, p_candidate_hash text)
returns table(result text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.otp_codes%rowtype;
begin
    select * into v_row from public.otp_codes
     where email = lower(trim(p_email)) for update;
    if not found or v_row.consumed_at is not null or v_row.expires_at <= now() then
        return query select 'invalid'::text; return;
    end if;
    if v_row.attempts >= 5 then
        return query select 'locked'::text; return;
    end if;
    if v_row.code_hash <> p_candidate_hash then
        update public.otp_codes set attempts = attempts + 1 where email = v_row.email;
        return query select case when v_row.attempts + 1 >= 5 then 'locked' else 'invalid' end;
        return;
    end if;
    update public.otp_codes set consumed_at = now()
     where email = v_row.email and consumed_at is null;
    return query select 'verified'::text;
end;
$$;
revoke all on function public.consume_satyam_otp_code(text, text) from public, anon, authenticated;
grant execute on function public.consume_satyam_otp_code(text, text) to service_role;
