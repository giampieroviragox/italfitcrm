-- Photos in the student–coach chat (docs/chat.md).
--
-- A message can carry one photo, with an optional caption. The file lives in
-- the private storage bucket "chat-foto" at "<student>/<author>-<client>.jpg"
-- and is served only by /api/chat/[studentId]/foto/[messageId] after the same
-- access check as the conversation. The path never reaches the browser.

alter table public.crm_chat_messages
  add column if not exists photo_path text,
  add column if not exists photo_width integer,
  add column if not exists photo_height integer;

-- Text is optional when there is a photo; the photo stays in its own
-- conversation's folder and has sane dimensions.
alter table public.crm_chat_messages drop constraint if exists crm_chat_messages_body_check;
alter table public.crm_chat_messages drop constraint if exists crm_chat_messages_content_check;
alter table public.crm_chat_messages add constraint crm_chat_messages_content_check check (
  char_length(body) <= 4000
  and (btrim(body) <> '' or photo_path is not null)
  and (
    photo_path is null
    or (
      split_part(photo_path, '/', 1) = student_id
      and photo_path ~ '^[^/]+/[0-9a-f-]+-[0-9a-f-]+\.jpg$'
      and photo_width between 1 and 4096
      and photo_height between 1 and 4096
    )
  )
);

-- The browser gets the photo's size (for the layout), never its path.
create or replace function public.crm_chat_message_json(m public.crm_chat_messages, p_user uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', m.id, 'seq', m.seq, 'clientId', m.client_id,
    'authorKind', m.author_kind, 'authorRecord', m.author_record,
    'mine', m.author_user_id = p_user,
    'body', m.body, 'createdAt', m.created_at)
  || case when m.photo_path is null then '{}'::jsonb
     else jsonb_build_object('photo', jsonb_build_object(
       'width', m.photo_width, 'height', m.photo_height)) end
$$;

create or replace function public.crm_chat_inbox(p_user uuid, p_students text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'studentId', t.student_id,
      'lastSeq', t.last_seq,
      'lastMessageAt', t.last_message_at,
      'readSeq', coalesce(r.last_read_seq, 0),
      'unread', (select count(*) from public.crm_chat_messages m
        where m.student_id = t.student_id and m.seq > coalesce(r.last_read_seq, 0)
          and m.author_user_id <> p_user),
      'last', (select jsonb_build_object(
          'authorKind', m.author_kind, 'authorRecord', m.author_record,
          'mine', m.author_user_id = p_user, 'body', left(m.body, 160),
          'photo', m.photo_path is not null)
        from public.crm_chat_messages m
        where m.student_id = t.student_id and m.seq = t.last_seq))
    order by t.last_message_at desc nulls last, t.student_id), '[]'::jsonb)
  from public.crm_chat_threads t
  left join public.crm_chat_reads r on r.student_id = t.student_id and r.user_id = p_user
  where t.student_id = any (p_students) and t.last_seq > 0
$$;

-- Same as before, plus an optional photo {path, width, height} already
-- stored by the server. Replaces the version without it.
drop function if exists public.crm_chat_post(text, uuid, text, text, uuid, text, uuid[]);
create or replace function public.crm_chat_post(
  p_student text, p_author uuid, p_kind text, p_record text,
  p_client uuid, p_body text, p_recipients uuid[], p_photo jsonb default null)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  saved public.crm_chat_messages;
  next_seq bigint;
begin
  insert into public.crm_chat_threads (student_id) values (p_student)
  on conflict (student_id) do nothing;
  -- One writer per conversation at a time: numbers follow commit order.
  perform 1 from public.crm_chat_threads where student_id = p_student for update;

  select * into saved from public.crm_chat_messages
  where student_id = p_student and client_id = p_client;
  if found then
    if saved.author_user_id <> p_author then
      raise exception 'Messaggio non valido.' using errcode = 'PT400';
    end if;
    return public.crm_chat_message_json(saved, p_author) || '{"duplicate": true}'::jsonb;
  end if;

  if (select count(*) from public.crm_chat_messages
      where author_user_id = p_author and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'Stai inviando troppi messaggi. Riprova tra poco.' using errcode = 'PT429';
  end if;

  update public.crm_chat_threads
  set last_seq = last_seq + 1, last_message_at = now()
  where student_id = p_student
  returning last_seq into next_seq;

  insert into public.crm_chat_messages
    (student_id, seq, client_id, author_user_id, author_kind, author_record, body,
     photo_path, photo_width, photo_height)
  values (p_student, next_seq, p_client, p_author, p_kind, p_record, p_body,
     p_photo->>'path', (p_photo->>'width')::integer, (p_photo->>'height')::integer)
  returning * into saved;

  -- Writing a message means having read the conversation up to it.
  insert into public.crm_chat_reads (student_id, user_id, reader_kind, last_read_seq)
  values (p_student, p_author, p_kind, next_seq)
  on conflict (student_id, user_id) do update
  set last_read_seq = greatest(public.crm_chat_reads.last_read_seq, excluded.last_read_seq),
      reader_kind = excluded.reader_kind, updated_at = now();

  perform public.crm_chat_ring(p_student, next_seq, 'message', p_recipients);
  return public.crm_chat_message_json(saved, p_author) || '{"duplicate": false}'::jsonb;
end $$;

-- Server-only, like the rest of the data layer.
do $$
declare f text;
begin
  foreach f in array array[
    'crm_chat_message_json(public.crm_chat_messages, uuid)',
    'crm_chat_inbox(uuid, text[])',
    'crm_chat_post(text, uuid, text, text, uuid, text, uuid[], jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
