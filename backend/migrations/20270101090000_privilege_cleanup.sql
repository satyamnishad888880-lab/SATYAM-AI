-- Remove unnecessary table-level capabilities from public-facing roles.
-- SELECT on game_notices is intentionally untouched so existing public reads remain.
begin;

revoke references, trigger, truncate, maintain
  on table public.character_slots,
            public.creator_profiles,
            public.game_notices,
            public.help_reports
  from anon, authenticated;

do $$
declare
  v_table regclass;
  v_role text;
  v_privilege text;
begin
  foreach v_table in array array[
    'public.character_slots'::regclass,
    'public.creator_profiles'::regclass,
    'public.game_notices'::regclass,
    'public.help_reports'::regclass
  ] loop
    foreach v_role in array array['anon', 'authenticated'] loop
      foreach v_privilege in array array['REFERENCES', 'TRIGGER', 'TRUNCATE', 'MAINTAIN'] loop
        if pg_catalog.has_table_privilege(v_role, v_table, v_privilege) then
          raise exception 'Privilege % remains for role % on %', v_privilege, v_role, v_table;
        end if;
      end loop;
    end loop;
  end loop;
end;
$$;

-- No REVOKE/GRANT for SELECT on game_notices: its existing SELECT ACL is preserved.
commit;
