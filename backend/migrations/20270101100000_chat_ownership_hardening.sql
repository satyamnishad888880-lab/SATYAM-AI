-- Harden complete_chat_request ownership and its composite conversation FK.
-- Apply only after the custom identity migration has been reviewed and approved.
begin;

do $$
begin
  if exists (
    select 1
      from public.chat_messages m
      left join public.chat_conversations c
        on c.id = m.conversation_id
       and c.user_id = m.user_id
     where c.id is null
  ) then
    raise exception 'chat_messages contains missing or cross-user conversation ownership; repair before applying';
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_constraint
     where conrelid = 'public.chat_conversations'::regclass
       and conname = 'chat_conversations_id_user_id_key'
  ) then
    alter table public.chat_conversations
      add constraint chat_conversations_id_user_id_key unique (id, user_id);
  end if;

  if exists (
    select 1 from pg_catalog.pg_constraint
     where conrelid = 'public.chat_messages'::regclass
       and conname = 'chat_messages_conversation_id_fkey'
  ) then
    alter table public.chat_messages
      drop constraint chat_messages_conversation_id_fkey;
  end if;

  if not exists (
    select 1 from pg_catalog.pg_constraint
     where conrelid = 'public.chat_messages'::regclass
       and conname = 'chat_messages_conversation_user_id_fkey'
  ) then
    alter table public.chat_messages
      add constraint chat_messages_conversation_user_id_fkey
      foreign key (conversation_id, user_id)
      references public.chat_conversations (id, user_id)
      on delete cascade;
  end if;
end;
$$;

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
set search_path = pg_catalog, pg_temp
as $$
declare
  v_response_id uuid;
begin
  -- Serialize completion against lease reclamation.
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

  -- Explicit ownership check inside this transaction; never trust a caller
  -- supplied conversation id without matching both id and validated user id.
  perform 1
    from public.chat_conversations c
   where c.id = p_conversation_id
     and c.user_id = p_user_id
   for key share;

  if not found then
    raise exception 'Conversation not found for this user'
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

commit;
