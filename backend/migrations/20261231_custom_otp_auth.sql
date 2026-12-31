-- SATYAM AI custom OTP/session storage. Apply only after explicit production DB approval.
create table if not exists public.satyam_email_otps (
    email text primary key,
    code_salt text not null,
    code_hash text not null,
    expires_at timestamptz not null,
    attempts integer not null default 0 check (attempts >= 0),
    consumed_at timestamptz,
    created_at timestamptz not null default now(),
    request_ip inet
);
create table if not exists public.satyam_auth_sessions (
    session_id uuid primary key,
    user_id uuid not null references auth.users(id) on delete cascade,
    expires_at timestamptz not null,
    revoked_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists satyam_auth_sessions_user_id_idx on public.satyam_auth_sessions(user_id);
alter table public.satyam_email_otps enable row level security;
alter table public.satyam_auth_sessions enable row level security;
revoke all on public.satyam_email_otps, public.satyam_auth_sessions from anon, authenticated;
grant all on public.satyam_email_otps, public.satyam_auth_sessions to service_role;

create or replace function public.consume_satyam_email_otp(p_email text, p_candidate_hash text)
returns table(result text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_row public.satyam_email_otps%rowtype;
begin
    select * into v_row from public.satyam_email_otps
     where email = lower(trim(p_email)) for update;
    if not found or v_row.consumed_at is not null or v_row.expires_at <= now() then
        return query select 'invalid'::text; return;
    end if;
    if v_row.attempts >= 5 then
        return query select 'locked'::text; return;
    end if;
    if v_row.code_hash <> p_candidate_hash then
        update public.satyam_email_otps set attempts = attempts + 1
         where email = v_row.email;
        return query select case when v_row.attempts + 1 >= 5 then 'locked' else 'invalid' end;
        return;
    end if;
    update public.satyam_email_otps set consumed_at = now()
     where email = v_row.email and consumed_at is null;
    return query select 'verified'::text;
end;
$$;
revoke all on function public.consume_satyam_email_otp(text, text) from public, anon, authenticated;
grant execute on function public.consume_satyam_email_otp(text, text) to service_role;
