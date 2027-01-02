-- Restrict guild membership rows to members of the same guild.
-- The helper reads guild_members as its owner (postgres) so this policy
-- does not recursively invoke guild_members' own RLS policy.
-- This migration is intentionally staged in Git only; do not apply without approval.

begin;

create schema if not exists private;

-- Keep the helper outside exposed API schemas and limit who can invoke it.
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.current_user_guild_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select gm.guild_id
  from public.guild_members as gm
  where gm.user_id = (select auth.uid());
$function$;

-- Guarantee the helper bypasses guild_members RLS rather than re-entering it.
alter function private.current_user_guild_ids() owner to postgres;

-- SECURITY DEFINER functions are executable by PUBLIC by default.
revoke all on function private.current_user_guild_ids() from public, anon, authenticated;
grant execute on function private.current_user_guild_ids() to authenticated;

drop policy if exists "Players read guild memberships"
  on public.guild_members;

create policy "Guild members read same-guild memberships"
  on public.guild_members
  for select
  to authenticated
  using (
    guild_id in (select private.current_user_guild_ids())
  );

commit;
