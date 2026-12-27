-- DRAFT ONLY. Follow-up to 20261227_custom_otp_engine.sql.
-- Do not apply to live Supabase until separately approved.
-- Implements transactional OTP consumption and session-family lifecycle.
begin;

alter table satyam_private.login_sessions
    add column family_id uuid not null default gen_random_uuid(),
    add column rotated_from_session_id uuid
        references satyam_private.login_sessions(id);

create index login_sessions_family_active_idx
    on satyam_private.login_sessions (family_id, expires_at desc)
    where revoked_at is null;

-- OTP comparison and one-time consumption are handled by the backend in a
-- single transaction, using hmac.compare_digest while this row is locked.
-- Create the first session after successful OTP verification.
create or replace function satyam_private.create_login_session(
    p_user_id uuid,
    p_token_hash text,
    p_expires_at timestamptz,
    p_user_agent text default null,
    p_ip_hash text default null
)
returns table (result text, new_session_id uuid)
language plpgsql
security invoker
set search_path = pg_catalog, satyam_private
as $$
declare
    v_user_id uuid;
    v_session_id uuid;
begin
    if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
       or p_expires_at <= clock_timestamp() then
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    select id into v_user_id
      from satyam_private.users
     where id = p_user_id and status = 'active'
     for key share;

    if not found then
        return query select 'invalid_user'::text, null::uuid;
        return;
    end if;

    insert into satyam_private.login_sessions (
        user_id, session_token_hash, expires_at, user_agent, ip_hash
    ) values (
        v_user_id, p_token_hash, p_expires_at, p_user_agent, p_ip_hash
    ) returning id into v_session_id;

    return query select 'created'::text, v_session_id;
end;
$$;

-- Initial session issuance and rotation are transactional. The backend
-- supplies only SHA-256(token); raw tokens are never passed to SQL.
create or replace function satyam_private.rotate_login_session(
    p_old_token_hash text,
    p_new_token_hash text,
    p_new_expires_at timestamptz,
    p_user_agent text default null,
    p_ip_hash text default null
)
returns table (result text, new_session_id uuid)
language plpgsql
security invoker
set search_path = pg_catalog, satyam_private
as $$
declare
    v_old satyam_private.login_sessions%rowtype;
    v_new_id uuid;
begin
    if p_old_token_hash is null or p_old_token_hash !~ '^[0-9a-f]{64}$'
       or p_new_token_hash is null or p_new_token_hash !~ '^[0-9a-f]{64}$'
       or p_old_token_hash = p_new_token_hash
       or p_new_expires_at <= clock_timestamp() then
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    select * into v_old
      from satyam_private.login_sessions
     where session_token_hash = p_old_token_hash
     for update;

    if not found then
        return query select 'invalid'::text, null::uuid;
        return;
    end if;

    -- A revoked/expired token presented again is treated as reuse. Revoke
    -- every session in the family, including any rotated successor.
    if v_old.revoked_at is not null or v_old.expires_at <= clock_timestamp() then
        update satyam_private.login_sessions
           set revoked_at = coalesce(revoked_at, clock_timestamp())
         where family_id = v_old.family_id;
        return query select 'reuse_detected'::text, null::uuid;
        return;
    end if;

    update satyam_private.login_sessions
       set revoked_at = clock_timestamp()
     where id = v_old.id and revoked_at is null;

    insert into satyam_private.login_sessions (
        user_id, session_token_hash, expires_at, user_agent, ip_hash,
        family_id, rotated_from_session_id
    ) values (
        v_old.user_id, p_new_token_hash, p_new_expires_at, p_user_agent,
        p_ip_hash, v_old.family_id, v_old.id
    )
    returning id into v_new_id;

    return query select 'rotated'::text, v_new_id;
end;
$$;

create or replace function satyam_private.revoke_login_session(
    p_token_hash text
)
returns boolean
language plpgsql
security invoker
set search_path = pg_catalog, satyam_private
as $$
declare
    v_id uuid;
begin
    if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
        return false;
    end if;

    update satyam_private.login_sessions
       set revoked_at = coalesce(revoked_at, clock_timestamp())
     where session_token_hash = p_token_hash
       and revoked_at is null
    returning id into v_id;
    return v_id is not null;
end;
$$;

-- Call for every authenticated request. A revoked token replay revokes its
-- whole family. User identity is returned only from the stored session row.
create or replace function satyam_private.verify_login_session(
    p_token_hash text
)
returns table (result text, verified_user_id uuid)
language plpgsql
security invoker
set search_path = pg_catalog, satyam_private
as $$
declare
    v_session satyam_private.login_sessions%rowtype;
begin
    if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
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

    update satyam_private.login_sessions
       set last_seen_at = clock_timestamp()
     where id = v_session.id;

    return query select 'valid'::text, v_session.user_id;
end;
$$;

revoke all on function satyam_private.verify_otp_and_create_session(uuid, text, text, timestamptz, text, text)
    from public, anon, authenticated;
revoke all on function satyam_private.create_login_session(uuid, text, timestamptz, text, text)
    from public, anon, authenticated;
revoke all on function satyam_private.rotate_login_session(text, text, timestamptz, text, text)
    from public, anon, authenticated;
revoke all on function satyam_private.revoke_login_session(text)
    from public, anon, authenticated;
revoke all on function satyam_private.verify_login_session(text)
    from public, anon, authenticated;

grant execute on function satyam_private.verify_otp_and_create_session(uuid, text, text, timestamptz, text, text) to service_role;
grant execute on function satyam_private.create_login_session(uuid, text, timestamptz, text, text) to service_role;
grant execute on function satyam_private.rotate_login_session(text, text, timestamptz, text, text) to service_role;
grant execute on function satyam_private.revoke_login_session(text) to service_role;
grant execute on function satyam_private.verify_login_session(text) to service_role;

-- Contract: OTP login MUST call verify_otp_and_create_session(). It consumes
-- the challenge and inserts the first session in the same transaction. The
-- standalone create_login_session() is service-role-only for trusted internal
-- flows; it is not a substitute for OTP verification during login.
comment on function satyam_private.verify_otp_and_create_session(uuid, text, text, timestamptz, text, text)
    is 'Atomic OTP verification, one-time consumption, and initial session issuance';
comment on function satyam_private.create_login_session(uuid, text, timestamptz, text, text)
    is 'Trusted service-role helper; OTP login must use verify_otp_and_create_session';

commit;

-- IMPORTANT SECURITY NOTES:
-- * PostgreSQL text equality is not specified to be constant-time. HMAC with
--   a high-entropy server pepper prevents offline six-digit OTP enumeration;
--   for strict constant-time comparison, use a backend transaction that
--   SELECTs FOR UPDATE, compares with hmac.compare_digest, then updates before
--   committing. Do not split that sequence across separate HTTP/RPC calls.
-- * Session family reuse detection works when an old rotated/revoked token is
--   presented again. A family is revoked in the same transaction.
-- * Hashes are lowercase SHA-256 hex (64 chars); the backend must reject
--   malformed tokens before calling these functions.
