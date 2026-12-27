-- STAGING ONLY — grant the OTP verifier its required purpose column.
-- Apply only to the isolated Railway OTP staging PostgreSQL database.
-- Never run against live Supabase or production.
begin;

grant select (id, user_id, email_normalized, purpose, otp_hash, expires_at,
              attempt_count, max_attempts, consumed_at, locked_at)
    on satyam_private.otp_verifications to satyam_authenticator;

commit;
