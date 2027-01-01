from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_custom_auth_endpoints_exist_and_supabase_auth_is_not_used_for_login():
    source = (ROOT / "app" / "main.py").read_text()
    service = (ROOT / "app" / "auth_service.py").read_text()
    assert '@app.post("/api/auth/send-otp")' in source
    assert '@app.post("/api/auth/verify-otp")' in source
    assert '@app.get("/api/auth/me")' in source
    assert '@app.post("/api/auth/logout")' in source
    assert "signInWithOtp" not in source
    assert "verifyOtp" not in source
    assert "auth.admin" not in service
    assert 'table("users")' in service
    assert 'table("sessions")' in service


def test_otp_migration_has_conflict_preflight_and_canonical_idempotent_provisioning():
    sql = (ROOT / "migrations" / "20261231_custom_otp_auth.sql").read_text().lower()
    assert "a.id <> u.id" in sql
    assert "where public.users.id = excluded.id" in sql
    assert "expected exactly 22 public fks" in sql
    assert "home_furniture.owner_id" in sql
    assert "home_furniture_owner_id_fkey" in sql
    assert "player_guilds.leader_id" in sql
    assert "player_guilds_leader_id_fkey" in sql
    assert "confdeltype = 'a'" in sql
    assert "exactly 21 cascade auth.users fks" in sql
    assert "v_after.confdeltype is distinct from fk.confdeltype" in sql
    assert "on_auth_user_created_satyam_character" in sql
    assert "drop trigger if exists on_auth_user_created" in sql
    assert "player_profiles (user_id, username, display_name)" in sql
    assert "username is unique" in sql
    assert "v_username := v_base_name || '_' || replace(new.id::text, '-', '')" in sql
    assert "on conflict (user_id, floor_number) do nothing" in sql
    assert "required default world floor 1 is missing" in sql
    for table in ("player_profiles", "player_preferences", "player_currencies",
                  "player_progress", "player_houses", "player_characters",
                  "player_floor_progress"):
        assert f"insert into public.{table}" in sql
    assert "creator_profiles is intentionally lazy" in sql
    assert "email_confirmed_at, created_at" in sql
    assert "set search_path = pg_catalog, pg_temp" in sql


def test_privilege_cleanup_revokes_only_requested_capabilities_and_preserves_game_notices_select():
    sql = (ROOT / "migrations" / "20270101090000_privilege_cleanup.sql").read_text().lower()
    assert "revoke references, trigger, truncate, maintain" in sql
    for table in ("character_slots", "creator_profiles", "game_notices", "help_reports"):
        assert f"public.{table}" in sql
    assert "from anon, authenticated" in sql
    assert "revoke select" not in sql
    assert "grant select" not in sql
    assert "no revoke/grant for select on game_notices" in sql


def test_chat_ownership_migration_has_composite_fk_and_transactional_ownership_check():
    sql = (ROOT / "migrations" / "20270101100000_chat_ownership_hardening.sql").read_text().lower()
    assert "unique (id, user_id)" in sql
    assert "foreign key (conversation_id, user_id)" in sql
    assert "c.id = p_conversation_id" in sql
    assert "c.user_id = p_user_id" in sql
    assert "set search_path = pg_catalog, pg_temp" in sql
    assert "revoke all on function public.complete_chat_request" in sql
    assert "grant execute on function public.complete_chat_request" in sql


def test_custom_chat_remains_ephemeral_and_rpc_user_id_is_typed_verified_identity():
    main = (ROOT / "app" / "main.py").read_text()
    service = (ROOT / "app" / "service.py").read_text()
    assert "from app.service import ChatService" not in main
    assert "ChatService(" not in main
    assert "_user_id" not in main
    assert "identity: VerifiedSession = Depends(require_user)" in main
    assert "identity: VerifiedSession" in service
    assert '"p_user_id": identity.user_id' in service
