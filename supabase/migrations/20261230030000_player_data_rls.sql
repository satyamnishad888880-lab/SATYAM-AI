-- Player-data RLS hardening, applied to the live SATYAM AI Supabase project.
-- Authoritative progression, currency, and inventory writes remain server-side.

begin;

revoke all privileges on table
  public.player_profiles,
  public.player_progress,
  public.player_currencies,
  public.player_inventory,
  public.player_houses,
  public.player_preferences
from anon, authenticated;

revoke all privileges (user_id, username, display_name, role, created_at,
  character_name, avatar_class, weapon_style, appearance_id,
  appearance_revision, updated_at)
on table public.player_profiles from anon, authenticated;

revoke all privileges (user_id, level, xp, current_region, updated_at)
on table public.player_progress from anon, authenticated;

revoke all privileges (user_id, coins, diamonds)
on table public.player_currencies from anon, authenticated;

revoke all privileges (id, user_id, item_id, item_name, quantity, created_at)
on table public.player_inventory from anon, authenticated;

revoke all privileges (user_id, house_level, house_style, furniture)
on table public.player_houses from anon, authenticated;

revoke all privileges (user_id, settings, updated_at)
on table public.player_preferences from anon, authenticated;

alter table public.player_profiles enable row level security;
alter table public.player_progress enable row level security;
alter table public.player_currencies enable row level security;
alter table public.player_inventory enable row level security;
alter table public.player_houses enable row level security;
alter table public.player_preferences enable row level security;

grant select on table public.player_profiles to authenticated;
grant insert (user_id, username, display_name, character_name, avatar_class, weapon_style, appearance_id)
on table public.player_profiles to authenticated;
grant update (username, display_name, character_name, avatar_class, weapon_style, appearance_id)
on table public.player_profiles to authenticated;

grant select on table public.player_preferences to authenticated;
grant insert (user_id, settings) on table public.player_preferences to authenticated;
grant update (settings) on table public.player_preferences to authenticated;

grant select on table public.player_houses to authenticated;
grant update (house_style) on table public.player_houses to authenticated;

grant select on table public.player_progress to authenticated;
grant select on table public.player_currencies to authenticated;
grant select on table public.player_inventory to authenticated;

drop policy if exists "Players read their own profile" on public.player_profiles;
drop policy if exists "Players update their own username" on public.player_profiles;
drop policy if exists profile_read_own on public.player_profiles;
drop policy if exists profile_select_own on public.player_profiles;
drop policy if exists profile_update_own on public.player_profiles;

drop policy if exists "Players create own preferences" on public.player_preferences;
drop policy if exists "Players read own preferences" on public.player_preferences;
drop policy if exists "Players update own preferences" on public.player_preferences;

drop policy if exists house_read_own on public.player_houses;
drop policy if exists house_update_own on public.player_houses;

drop policy if exists "Players read their own currency" on public.player_currencies;
drop policy if exists currency_read_own on public.player_currencies;

drop policy if exists "Players read own inventory" on public.player_inventory;
drop policy if exists inventory_read_own on public.player_inventory;

drop policy if exists progress_read_own on public.player_progress;

create policy player_profiles_select_own on public.player_profiles
for select to authenticated using ((select auth.uid()) = user_id);
create policy player_profiles_insert_own on public.player_profiles
for insert to authenticated with check ((select auth.uid()) = user_id);
create policy player_profiles_update_own on public.player_profiles
for update to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy player_preferences_select_own on public.player_preferences
for select to authenticated using ((select auth.uid()) = user_id);
create policy player_preferences_insert_own on public.player_preferences
for insert to authenticated with check ((select auth.uid()) = user_id);
create policy player_preferences_update_own on public.player_preferences
for update to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy player_houses_select_own on public.player_houses
for select to authenticated using ((select auth.uid()) = user_id);
create policy player_houses_update_own on public.player_houses
for update to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy player_progress_select_own on public.player_progress
for select to authenticated using ((select auth.uid()) = user_id);
create policy player_currencies_select_own on public.player_currencies
for select to authenticated using ((select auth.uid()) = user_id);
create policy player_inventory_select_own on public.player_inventory
for select to authenticated using ((select auth.uid()) = user_id);

commit;
