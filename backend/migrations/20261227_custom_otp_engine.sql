-- DRAFT ONLY — do not apply to the live Supabase project until the
-- project permissions are restored and this migration is reviewed.
--
-- Custom SATYAM AI email-OTP foundation.
-- All tables live in a non-exposed schema. Browser roles receive no grants;
-- the trusted backend uses the server-only service_role credential.
-- RLS remains enabled as defense in depth (service_role bypasses RLS).

begin;

create schema if not exists satyam_private;

revoke all on schema satyam_private from public, anon, authenticated;
grant usage on schema satyam_private to service_role;

create table satyam_private.users (
    id uuid primary key default gen_random_uuid(),
    email text not null,
    email_normalized text generated always as (lower(btrim(email))) stored,
    phone_number text,
    full_name text,
    password_hash text,
    email_verified_at timestamptz,
    phone_verified_at timestamptz,
    status text not null default 'active'
        check (status in ('active', 'disabled', 'deleted')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint users_email_nonblank check (length(email_normalized) > 3)
);

create unique index users_email_normalized_uidx
    on satyam_private.users (email_normalized);

create unique index users_phone_number_uidx
    on satyam_private.users (phone_number)
    where phone_number is not null;

-- OTP challenge is keyed to the normalized email so registration can be
-- verified before a users row exists. otp_hash must be an HMAC/hash computed
-- by the backend with a server-side pepper; never store the six-digit code.
create table satyam_private.otp_verifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references satyam_private.users(id) on delete cascade,
    email_normalized text not null,
    purpose text not null default 'login'
        check (purpose in ('signup', 'login', 'email_change', 'password_reset')),
    otp_hash text not null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null default (now() + interval '2 minutes'),
    attempt_count integer not null default 0 check (attempt_count >= 0),
    max_attempts integer not null default 5 check (max_attempts = 5),
    consumed_at timestamptz,
    locked_at timestamptz,
    constraint otp_expiry_two_minutes check (expires_at <= created_at + interval '2 minutes'),
    constraint otp_consumed_and_locked_not_both check (
        consumed_at is null or locked_at is null
    )
);

create index otp_verifications_email_created_idx
    on satyam_private.otp_verifications (email_normalized, created_at desc);

create index otp_verifications_user_created_idx
    on satyam_private.otp_verifications (user_id, created_at desc)
    where user_id is not null;

-- One quota row per normalized email and UTC calendar date. The backend must
-- reserve quota atomically through reserve_daily_otp_quota before sending.
create table satyam_private.otp_daily_quota (
    email_normalized text not null,
    quota_date date not null,
    request_count integer not null default 0
        check (request_count between 0 and 6),
    updated_at timestamptz not null default now(),
    primary key (email_normalized, quota_date)
);

create table satyam_private.login_sessions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references satyam_private.users(id) on delete cascade,
    session_token_hash text not null unique,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    last_seen_at timestamptz not null default now(),
    revoked_at timestamptz,
    user_agent text,
    ip_hash text,
    constraint login_session_expiry_after_creation check (expires_at > created_at)
);

create index login_sessions_user_active_idx
    on satyam_private.login_sessions (user_id, expires_at desc)
    where revoked_at is null;

create table satyam_private.login_attempts (
    id bigint generated always as identity primary key,
    email_normalized text not null,
    attempted_at timestamptz not null default now(),
    succeeded boolean not null default false,
    failure_reason text
        check (failure_reason is null or failure_reason in (
            'unknown_email', 'invalid_otp', 'expired_otp',
            'locked_otp', 'quota_exceeded', 'disabled_user'
        )),
    ip_hash text,
    user_agent text
);

create index login_attempts_email_time_idx
    on satyam_private.login_attempts (email_normalized, attempted_at desc);

-- Atomic daily quota reservation. Returns true only when this request has
-- secured one of the six slots for the current UTC day.
create or replace function satyam_private.reserve_daily_otp_quota(
    p_email_normalized text
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, satyam_private
as $$
declare
    v_count integer;
    v_day date := (now() at time zone 'utc')::date;
begin
    if p_email_normalized is null
       or length(btrim(p_email_normalized)) < 4
       or p_email_normalized <> lower(btrim(p_email_normalized)) then
        raise exception 'A normalized email address is required'
            using errcode = '22023';
    end if;

    insert into satyam_private.otp_daily_quota (
        email_normalized, quota_date, request_count
    )
    values (p_email_normalized, v_day, 1)
    on conflict (email_normalized, quota_date)
    do update
       set request_count = satyam_private.otp_daily_quota.request_count + 1,
           updated_at = now()
     where satyam_private.otp_daily_quota.request_count < 6
    returning request_count into v_count;

    return v_count is not null;
end;
$$;

-- All five tables are private to the trusted backend. RLS is enabled on every
-- table; no client policies are created intentionally.
alter table satyam_private.users enable row level security;
alter table satyam_private.otp_verifications enable row level security;
alter table satyam_private.otp_daily_quota enable row level security;
alter table satyam_private.login_sessions enable row level security;
alter table satyam_private.login_attempts enable row level security;

revoke all on all tables in schema satyam_private from public, anon, authenticated;
revoke all on all sequences in schema satyam_private from public, anon, authenticated;
revoke all on function satyam_private.reserve_daily_otp_quota(text)
    from public, anon, authenticated;

grant select, insert, update, delete on all tables in schema satyam_private to service_role;
grant usage, select on all sequences in schema satyam_private to service_role;
grant execute on function satyam_private.reserve_daily_otp_quota(text) to service_role;

commit;

-- Operational notes:
-- 1. Backend only: use service_role from server environment; never VITE_*.
-- 2. OTP hash: HMAC-SHA-256 (or stronger keyed construction) with a server
--    secret pepper; compare in constant time. Six-digit OTPs are low entropy,
--    so an unkeyed fast hash alone is insufficient against offline guessing.
-- 3. Verify transaction must SELECT the challenge FOR UPDATE, reject expired,
--    consumed, or locked challenges, increment wrong attempts atomically,
--    set locked_at at attempt 5, and set consumed_at on success exactly once.
-- 4. Generate an opaque random session token; store only its cryptographic hash.
--    Return raw token once over TLS; validate hash, expiry, and revoked_at on
--    every protected backend request. Rotate/revoke on logout and password/
--    email security events.
-- 5. Quota is per normalized email per UTC calendar day (six requests).
--    Add IP/device abuse throttles separately; do not trust frontend counters.
-- 6. Email delivery uses a provider adapter (Resend SMTP/API) with secrets held
--    only by the backend. Do not log OTPs, raw session tokens, or provider keys.
-- 7. This migration does not create auth.users records and does not modify
--    Supabase Auth. AuthGate and API bearer verification must be migrated
--    together in a separately reviewed application change.
