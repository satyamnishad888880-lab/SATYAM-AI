# Player data RLS

The least-privilege player-data migration was applied to the live SATYAM AI Supabase project on 2026-12-30 and verified by inspecting the resulting policies and authenticated column grants. It was applied separately from the auth frontend PR; no auth.users trigger/function was created, dropped, or replaced.

## Access matrix

| Table | Authenticated access |
|---|---|
| player_profiles | SELECT own row; INSERT own row; UPDATE own safe identity/customization columns |
| player_preferences | SELECT/INSERT/UPDATE own row; only settings is writable |
| player_houses | SELECT own row; UPDATE own house_style only |
| player_progress | SELECT own row only; all writes server-side |
| player_currencies | SELECT own row only; all writes server-side |
| player_inventory | SELECT own rows only; all writes server-side |

The migration revokes existing table- and column-level grants for anon and authenticated before adding the least-privilege grants above. RLS policies use (select auth.uid()) = user_id. No DELETE privileges or policies are added.

House furniture is deliberately not client-writable: a JSON payload could otherwise mint unearned furniture. house_level, profile role, profile revision/timestamps, and preference timestamps also remain server-controlled.

## Existing auth.users trigger overlap

A read-only audit found five AFTER INSERT triggers on auth.users. They were left untouched by the migration. The earlier audit found overlapping seed attempts for player_profiles and player_currencies; those functions use conflict-safe inserts. Trigger consolidation remains a separate reviewed change after signup tests.

## Test scope

- tests/player_data_rls_test.sql is transaction-wrapped and rolls back test users/data.
- Run pgTAP only against an isolated local/staging database with the same baseline schema and trigger functions, never against production.
- pgTAP policy tests prove database policy behavior only; they do not prove real signup, email confirmation, or app-level profile/preferences persistence.
- A real Email + Password signup, profile load, own profile/preferences save, sign out/reload, and persisted-value check remains a separate end-to-end gate.
