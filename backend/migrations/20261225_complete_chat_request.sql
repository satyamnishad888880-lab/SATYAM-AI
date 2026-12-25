-- Apply this migration to the same Supabase project before deploying the
-- backend version that calls complete_chat_request.
create or replace function public.complete_chat_request(
    p_user_id uuid,
    p_key text,
    p_lease timestamptz,
    p_conversation_id uuid,
    p_answer text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_response_id uuid;
begin
    -- Row lock serializes completion against lease reclamation.
    perform 1
      from public.chat_idempotency
     where user_id = p_user_id
       and key = p_key
       and status = 'processing'
       and created_at = p_lease
     for update;

    if not found then
        raise exception 'Lease expired before completion; stale worker was fenced'
            using errcode = 'P0001';
    end if;

    insert into public.chat_messages (
        conversation_id, user_id, role, content
    ) values (
        p_conversation_id, p_user_id, 'assistant', p_answer
    )
    returning id into v_response_id;

    update public.chat_idempotency
       set status = 'completed',
           response_ref = v_response_id
     where user_id = p_user_id
       and key = p_key
       and status = 'processing'
       and created_at = p_lease;

    if not found then
        raise exception 'Lease changed during completion; transaction rolled back'
            using errcode = 'P0001';
    end if;

    return v_response_id;
end;
$$;

revoke all on function public.complete_chat_request(uuid, text, timestamptz, uuid, text)
    from public, anon, authenticated;
grant execute on function public.complete_chat_request(uuid, text, timestamptz, uuid, text)
    to service_role;
