-- STAGING ONLY. Apply only to the isolated Railway OTP staging PostgreSQL DB.
-- Never run against live Supabase or any production database.
begin;

-- The runtime role may create an account only after a valid signup OTP has
-- been verified. The generated normalized-email column is not client-writable.
grant insert (email, email_verified_at, status)
    on satyam_private.users to satyam_authenticator;

drop policy if exists satyam_backend_users_signup_insert on satyam_private.users;
create policy satyam_backend_users_signup_insert on satyam_private.users
    for insert to satyam_authenticator
    with check (
        status = 'active'
        and email_verified_at is not null
        and email_verified_at <= clock_timestamp()
    );

commit;
