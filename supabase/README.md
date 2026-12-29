# Player data RLS migration — staging gate

This folder contains a reviewable migration and pgTAP coverage. **Do not apply this migration to production or merge it as part of PR #20.** It is not applied to any Supabase database by this PR.

## Access matrix

| Table | Authenticated access |
|---|---|
| player_profiles | SELECT own row; INSERT own row; UPDATE own safe identity/customization columns |
| player_preferences | SELECT/INSERT/UPDATE own row; only `settings` is writable |
| player_houses | SELECT own row; UPDATE own `house_style` only |
| player_progress | SELECT own row only; all writes server-side |
| player_currencies | SELECT own row only; all writes server-side |
| player_inventory | SELECT own rows only; all writes server-side |

The migration revokes existing table- and column-level grants for `anon` and `authenticated` before adding the least-privilege grants above. RLS policies use `(select auth.uid()) = user_id` for every operation. No DELETE privileges or policies are added.

House furniture is deliberately not client-writable: a JSON payload could otherwise mint unearned furniture. `house_level`, profile role, profile revision/timestamps, and preference timestamps also remain server-controlled.

## Existing auth.users trigger overlap (read-only audit, 2026-12-30)

The target Supabase project currently has five AFTER INSERT triggers on `auth.users`:
- `on_auth_user_created` → `handle_new_player`
- `on_auth_user_created_satworld` → `handle_new_auth_user`
- `on_auth_user_created_satyam` → `handle_new_satyam_player`
- `on_auth_user_created_satyam_character` → `handle_new_satyam_character`
- `on_auth_user_created_satyam_preferences` → `handle_new_satyam_preferences`

The earlier read-only audit found overlapping seed attempts for `player_profiles` and `player_currencies`; those functions use conflict-safe inserts. This migration does not create, drop, replace, or alter any auth trigger/function. Keep trigger consolidation as a separate reviewed change after signup tests.

## Test scope and release gate

- `tests/player_data_rls_test.sql` is transaction-wrapped and rolls back its test users/data.
- Run it only against an isolated local/staging database that has the same baseline schema and trigger functions. It is not safe to run against production.
- The test must pass before staging deployment. A successful pgTAP run proves database policy behavior only.
- Separately perform a fresh real Email + Password signup, email confirmation if enabled, profile load, own profile/preferences save, sign out/reload, and verify persisted values with the same user session.
- Do not merge this PR, apply the migration to production, or treat the signup -> save -> reload cycle as verified until that real application-level test is recorded.
- PR #20 remains separate and unmerged. No Supabase database changes are performed by this branch.
