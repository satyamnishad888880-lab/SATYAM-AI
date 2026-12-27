-- DRAFT ONLY — least-privilege runtime role for the custom OTP backend.
-- Apply only after separate review and explicit live-DB approval.
begin;

do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'satyam_authenticator') then
        create role satyam_authenticator nologin noinherit nobypassrls;
    end if;
    if not exists (select 1 from pg_roles where rolname = 'satyam_authenticator_login') then
        create role satyam_authenticator_login login noinherit nobypassrls;
    end if;
end
$$;

grant satyam_authenticator to satyam_authenticator_login;
grant usage on schema satyam_private to satyam_authenticator;

-- Remove the broad service_role grants from the earlier foundation migration.
revoke all on all tables in schema satyam_private from public, anon, authenticated, service_role;
revoke all on all sequences in schema satyam_private from public, anon, authenticated, service_role;
revoke all on function satyam_private.reserve_daily_otp_quota(text)
    from public, anon, authenticated, service_role;
revoke all on function satyam_private.create_login_session(uuid, text, timestamptz, text, text)
    from public, anon, authenticated, service_role;
revoke all on function satyam_private.rotate_login_session(text, text, timestamptz, text, text)
    from public, anon, authenticated, service_role;
revoke all on function satyam_private.revoke_login_session(text)
    from public, anon, authenticated, service_role;
revoke all on function satyam_private.verify_login_session(text)
    from public, anon, authenticated, service_role;

-- The application compares OTP HMACs in Python with hmac.compare_digest
-- while holding this transaction's SELECT ... FOR UPDATE row lock.
drop function if exists satyam_private.verify_otp_and_create_session(
    uuid, text, text, timestamptz, text, text
);

-- Only the operations used by the backend are granted; DELETE is never granted.
-- Column-level privileges prevent the backend from reading password hashes,
-- phone numbers, device metadata, or unrelated fields.
grant select (id, email_normalized, status)
    on satyam_private.users to satyam_authenticator;

grant select (id, user_id, email_normalized, otp_hash, expires_at,
              attempt_count, max_attempts, consumed_at, locked_at)
    on satyam_private.otp_verifications to satyam_authenticator;
grant insert (id, user_id, email_normalized, purpose, otp_hash, expires_at)
    on satyam_private.otp_verifications to satyam_authenticator;
grant update (attempt_count, locked_at, consumed_at)
    on satyam_private.otp_verifications to satyam_authenticator;

grant select (email_normalized, quota_date, request_count)
    on satyam_private.otp_daily_quota to satyam_authenticator;
grant insert (email_normalized, quota_date, request_count)
    on satyam_private.otp_daily_quota to satyam_authenticator;
grant update (request_count, updated_at)
    on satyam_private.otp_daily_quota to satyam_authenticator;

grant select (id, user_id, session_token_hash, expires_at, revoked_at, family_id)
    on satyam_private.login_sessions to satyam_authenticator;
grant insert (user_id, session_token_hash, expires_at, user_agent, ip_hash)
    on satyam_private.login_sessions to satyam_authenticator;
grant update (revoked_at, last_seen_at)
    on satyam_private.login_sessions to satyam_authenticator;

-- No access to login_attempts, no table-wide DELETE, TRUNCATE, REFERENCES or TRIGGER.
grant execute on function satyam_private.reserve_daily_otp_quota(text) to satyam_authenticator;
grant execute on function satyam_private.revoke_login_session(text) to satyam_authenticator;
grant execute on function satyam_private.verify_login_session(text) to satyam_authenticator;

-- Verify the owning account is still active on every authenticated request.
-- This function remains SECURITY INVOKER and needs only the runtime SELECT grant.
create or replace function satyam_private.verify_login_session(
    p_token_hash text
)
returns table (result text, verified_user_id uuid)
language plpgsql
security invoker
set search_path = pg_catalog, satyam_private
as $$
declare
    v_session record;
begin
    if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    select id, user_id, session_token_hash, expires_at, revoked_at, family_id
      into v_session
      from satyam_private.login_sessions
     where session_token_hash = p_token_hash
     for update;

    if not found then
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    if v_session.revoked_at is not null then
        update satyam_private.login_sessions
           set revoked_at = coalesce(revoked_at, clock_timestamp())
         where family_id = v_session.family_id;
        return query select 'reuse_detected'::text, null::uuid;
        return;
    end if;

    if v_session.expires_at <= clock_timestamp() then
        update satyam_private.login_sessions
           set revoked_at = clock_timestamp()
         where id = v_session.id;
        return query select 'expired'::text, null::uuid;
        return;
    end if;

    perform 1 from satyam_private.users
     where id = v_session.user_id and status = 'active';
    if not found then
        update satyam_private.login_sessions
           set revoked_at = clock_timestamp()
         where id = v_session.id;
        return query select 'invalid_user'::text, null::uuid;
        return;
    end if;

    update satyam_private.login_sessions
       set last_seen_at = clock_timestamp()
     where id = v_session.id;

    return query select 'valid'::text, v_session.user_id;
end;
$$;

-- RLS is defense-in-depth. The backend role has narrowly-scoped policies;
-- browser roles and service_role have neither grants nor policies here.
drop policy if exists satyam_backend_users_select on satyam_private.users;
create policy satyam_backend_users_select on satyam_private.users
    for select to satyam_authenticator using (true);

drop policy if exists satyam_backend_otp_select on satyam_private.otp_verifications;
drop policy if exists satyam_backend_otp_insert on satyam_private.otp_verifications;
drop policy if exists satyam_backend_otp_update on satyam_private.otp_verifications;
create policy satyam_backend_otp_select on satyam_private.otp_verifications
    for select to satyam_authenticator using (true);
create policy satyam_backend_otp_insert on satyam_private.otp_verifications
    for insert to satyam_authenticator with check (true);
create policy satyam_backend_otp_update on satyam_private.otp_verifications
    for update to satyam_authenticator using (true) with check (true);

drop policy if exists satyam_backend_quota_select on satyam_private.otp_daily_quota;
drop policy if exists satyam_backend_quota_insert on satyam_private.otp_daily_quota;
drop policy if exists satyam_backend_quota_update on satyam_private.otp_daily_quota;
create policy satyam_backend_quota_select on satyam_private.otp_daily_quota
    for select to satyam_authenticator using (true);
create policy satyam_backend_quota_insert on satyam_private.otp_daily_quota
    for insert to satyam_authenticator with check (true);
create policy satyam_backend_quota_update on satyam_private.otp_daily_quota
    for update to satyam_authenticator using (true) with check (true);

drop policy if exists satyam_backend_sessions_select on satyam_private.login_sessions;
drop policy if exists satyam_backend_sessions_insert on satyam_private.login_sessions;
drop policy if exists satyam_backend_sessions_update on satyam_private.login_sessions;
create policy satyam_backend_sessions_select on satyam_private.login_sessions
    for select to satyam_authenticator using (true);
create policy satyam_backend_sessions_insert on satyam_private.login_sessions
    for insert to satyam_authenticator with check (true);
create policy satyam_backend_sessions_update on satyam_private.login_sessions
    for update to satyam_authenticator using (true) with check (true);

alter default privileges in schema satyam_private
    revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema satyam_private
    revoke all on sequences from public, anon, authenticated, service_role;

commit;

-- Provisioning note: set a strong password for satyam_authenticator_login out of band.
-- DATABASE_URL must authenticate as that login role. The backend executes SET ROLE
-- satyam_authenticator on every connection; do not use postgres or service_role.
 then
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    select * into v_session
      from satyam_private.login_sessions
     where session_token_hash = p_token_hash
     for update;

    if not found then
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    if v_session.revoked_at is not null then
        update satyam_private.login_sessions
           set revoked_at = coalesce(revoked_at, clock_timestamp())
         where family_id = v_session.family_id;
        return query select 'reuse_detected'::text, null::uuid;
        return;
    end if;

    if v_session.expires_at <= clock_timestamp() then
        update satyam_private.login_sessions
           set revoked_at = clock_timestamp()
         where id = v_session.id;
        return query select 'expired'::text, null::uuid;
        return;
    end if;

    perform 1 from satyam_private.users
     where id = v_session.user_id and status = 'active';
    if not found then
        update satyam_private.login_sessions
           set revoked_at = clock_timestamp()
         where id = v_session.id;
        return query select 'invalid_user'::text, null::uuid;
        return;
    end if;

    update satyam_private.login_sessions
       set last_seen_at = clock_timestamp()
     where id = v_session.id;

    return query select 'valid'::text, v_session.user_id;
end;
$$;

-- RLS is defense-in-depth. The backend role has narrowly-scoped policies;
-- browser roles and service_role have neither grants nor policies here.
drop policy if exists satyam_backend_users_select on satyam_private.users;
create policy satyam_backend_users_select on satyam_private.users
    for select to satyam_authenticator using (true);

drop policy if exists satyam_backend_otp_select on satyam_private.otp_verifications;
drop policy if exists satyam_backend_otp_insert on satyam_private.otp_verifications;
drop policy if exists satyam_backend_otp_update on satyam_private.otp_verifications;
create policy satyam_backend_otp_select on satyam_private.otp_verifications
    for select to satyam_authenticator using (true);
create policy satyam_backend_otp_insert on satyam_private.otp_verifications
    for insert to satyam_authenticator with check (true);
create policy satyam_backend_otp_update on satyam_private.otp_verifications
    for update to satyam_authenticator using (true) with check (true);

drop policy if exists satyam_backend_quota_select on satyam_private.otp_daily_quota;
drop policy if exists satyam_backend_quota_insert on satyam_private.otp_daily_quota;
drop policy if exists satyam_backend_quota_update on satyam_private.otp_daily_quota;
create policy satyam_backend_quota_select on satyam_private.otp_daily_quota
    for select to satyam_authenticator using (true);
create policy satyam_backend_quota_insert on satyam_private.otp_daily_quota
    for insert to satyam_authenticator with check (true);
create policy satyam_backend_quota_update on satyam_private.otp_daily_quota
    for update to satyam_authenticator using (true) with check (true);

drop policy if exists satyam_backend_sessions_select on satyam_private.login_sessions;
drop policy if exists satyam_backend_sessions_insert on satyam_private.login_sessions;
drop policy if exists satyam_backend_sessions_update on satyam_private.login_sessions;
create policy satyam_backend_sessions_select on satyam_private.login_sessions
    for select to satyam_authenticator using (true);
create policy satyam_backend_sessions_insert on satyam_private.login_sessions
    for insert to satyam_authenticator with check (true);
create policy satyam_backend_sessions_update on satyam_private.login_sessions
    for update to satyam_authenticator using (true) with check (true);

alter default privileges in schema satyam_private
    revoke all on tables from public, anon, authenticated, service_role;
alter default privileges in schema satyam_private
    revoke all on sequences from public, anon, authenticated, service_role;

commit;

-- Provisioning note: set a strong password for satyam_authenticator_login out of band.
-- DATABASE_URL must authenticate as that login role. The backend executes SET ROLE
-- satyam_authenticator on every connection; do not use postgres or service_role.
