-- Chat between a student and the team that follows them (docs/chat.md).
--
-- One conversation per student. Messages are read and written only by the
-- server (service role), which checks who may see the student. The browser
-- receives just a "doorbell" through a private Realtime channel of its own
-- user ("inbox:<auth.uid>"): conversation and number, never the text.

-- ----------------------------------------------------------------- tables ---
create table if not exists public.crm_chat_threads (
  student_id text primary key references public.crm_students (id) on delete cascade,
  -- Last number given in this conversation; raised under the row lock, so
  -- numbers follow commit order: whoever read up to N has seen all up to N.
  last_seq bigint not null default 0,
  last_message_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.crm_chat_messages (
  id uuid primary key default gen_random_uuid(),
  student_id text not null references public.crm_chat_threads (student_id) on delete cascade,
  seq bigint not null,
  -- Chosen by the browser: a retry after a timeout returns the saved message.
  client_id uuid not null,
  -- From the verified session, never from the request body.
  author_user_id uuid not null,
  author_kind text not null check (author_kind in ('student', 'staff')),
  author_record text not null,
  body text not null check (char_length(body) between 1 and 4000 and btrim(body) <> ''),
  created_at timestamptz not null default now(),
  unique (student_id, seq),
  unique (student_id, client_id)
);
-- Rate limit: recent messages of one author.
create index if not exists crm_chat_messages_author_recent
  on public.crm_chat_messages (author_user_id, created_at desc);

create table if not exists public.crm_chat_reads (
  student_id text not null references public.crm_chat_threads (student_id) on delete cascade,
  user_id uuid not null,
  reader_kind text not null check (reader_kind in ('student', 'staff')),
  last_read_seq bigint not null default 0,
  updated_at timestamptz not null default now(),
  primary key (student_id, user_id)
);

alter table public.crm_chat_threads enable row level security;
alter table public.crm_chat_messages enable row level security;
alter table public.crm_chat_reads enable row level security;
revoke all on public.crm_chat_threads from public, anon, authenticated;
revoke all on public.crm_chat_messages from public, anon, authenticated;
revoke all on public.crm_chat_reads from public, anon, authenticated;

-- ---------------------------------------------------------------- helpers ---
create or replace function public.crm_chat_message_json(m public.crm_chat_messages, p_user uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  -- Auth IDs stay on the server: the browser gets the author's record.
  select jsonb_build_object(
    'id', m.id, 'seq', m.seq, 'clientId', m.client_id,
    'authorKind', m.author_kind, 'authorRecord', m.author_record,
    'mine', m.author_user_id = p_user,
    'body', m.body, 'createdAt', m.created_at)
$$;

-- Rings the inbox of each recipient. Delivered after commit; rolled back with
-- the transaction. Payload: conversation and number only.
create or replace function public.crm_chat_ring(p_student text, p_seq bigint, p_event text, p_recipients uuid[])
returns void language plpgsql volatile security invoker set search_path = '' as $$
declare r uuid;
begin
  foreach r in array coalesce(p_recipients, '{}'::uuid[]) loop
    perform realtime.send(
      jsonb_build_object('studentId', p_student, 'seq', p_seq),
      p_event, 'inbox:' || r::text, true);
  end loop;
end $$;

-- ------------------------------------------------------------------ reads ---
-- What the server needs to decide who sees one student: the student, their
-- plan assignments, the team and the active accounts. No other student.
create or replace function public.crm_chat_context(p_student text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'student', (select public.crm_student_json(s.id, s.payload, null, false)
      from public.crm_students s where s.id = p_student),
    'assignments', coalesce((select jsonb_agg(a.payload order by a.id)
      from public.crm_assignments a where a.student_id = p_student), '[]'::jsonb),
    'admins', coalesce((select jsonb_agg(public.crm_admin_json(x) order by x.id)
      from public.crm_admins x), '[]'::jsonb),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object(
        'userId', a.user_id, 'role', a.role, 'recordId', a.record_id) order by a.user_id)
      from public.crm_access a
      where a.active and (a.role in ('owner', 'admin')
        or (a.role = 'student' and a.record_id = p_student))), '[]'::jsonb))
$$;

-- One page of a conversation. `p_after`: newer than that number (oldest
-- first, for catching up). Otherwise the latest `p_limit`, or those before
-- `p_before` for older history.
create or replace function public.crm_chat_page(
  p_student text, p_user uuid, p_after bigint default null,
  p_before bigint default null, p_limit integer default 50)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with page as (
    select m.seq from public.crm_chat_messages m
    where m.student_id = p_student and p_after is not null and m.seq > p_after
    order by m.seq asc limit least(greatest(p_limit, 1), 200)
  ), recent as (
    select m.seq from public.crm_chat_messages m
    where m.student_id = p_student and p_after is null
      and (p_before is null or m.seq < p_before)
    order by m.seq desc limit least(greatest(p_limit, 1), 200)
  )
  select jsonb_build_object(
    'lastSeq', coalesce((select t.last_seq from public.crm_chat_threads t where t.student_id = p_student), 0),
    'messages', coalesce((select jsonb_agg(public.crm_chat_message_json(m, p_user) order by m.seq)
      from public.crm_chat_messages m
      where m.student_id = p_student
        and m.seq in (select seq from page union all select seq from recent)), '[]'::jsonb),
    'reads', jsonb_build_object(
      'mine', coalesce((select r.last_read_seq from public.crm_chat_reads r
        where r.student_id = p_student and r.user_id = p_user), 0),
      'student', coalesce((select max(r.last_read_seq) from public.crm_chat_reads r
        where r.student_id = p_student and r.reader_kind = 'student'), 0),
      'team', coalesce((select max(r.last_read_seq) from public.crm_chat_reads r
        where r.student_id = p_student and r.reader_kind = 'staff'), 0)))
$$;

-- Conversations among `p_students` that have messages, with what `p_user`
-- has not read yet (their own messages never count).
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
          'mine', m.author_user_id = p_user, 'body', left(m.body, 160))
        from public.crm_chat_messages m
        where m.student_id = t.student_id and m.seq = t.last_seq))
    order by t.last_message_at desc nulls last, t.student_id), '[]'::jsonb)
  from public.crm_chat_threads t
  left join public.crm_chat_reads r on r.student_id = t.student_id and r.user_id = p_user
  where t.student_id = any (p_students) and t.last_seq > 0
$$;

-- ----------------------------------------------------------------- writes ---
-- Saves one message, idempotent on `p_client`, and rings the recipients.
-- The caller has verified the session and that the author may see the
-- student; `p_recipients` are the accounts that may see it too.
create or replace function public.crm_chat_post(
  p_student text, p_author uuid, p_kind text, p_record text,
  p_client uuid, p_body text, p_recipients uuid[])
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
    (student_id, seq, client_id, author_user_id, author_kind, author_record, body)
  values (p_student, next_seq, p_client, p_author, p_kind, p_record, p_body)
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

-- Marks the conversation read up to `p_seq` (never backwards, never past the
-- last message). Rings the others only when something changed, for "Letto".
create or replace function public.crm_chat_mark_read(
  p_student text, p_user uuid, p_kind text, p_seq bigint, p_recipients uuid[])
returns bigint language plpgsql volatile security invoker set search_path = '' as $$
declare
  v_last bigint;
  v_previous bigint;
  v_target bigint;
begin
  select t.last_seq into v_last from public.crm_chat_threads t where t.student_id = p_student;
  if v_last is null then return 0; end if;
  v_target := least(greatest(p_seq, 0), v_last);
  select r.last_read_seq into v_previous from public.crm_chat_reads r
  where r.student_id = p_student and r.user_id = p_user;
  if v_previous is not null and v_previous >= v_target then return v_previous; end if;
  insert into public.crm_chat_reads (student_id, user_id, reader_kind, last_read_seq)
  values (p_student, p_user, p_kind, v_target)
  on conflict (student_id, user_id) do update
  set last_read_seq = greatest(public.crm_chat_reads.last_read_seq, excluded.last_read_seq),
      reader_kind = excluded.reader_kind, updated_at = now();
  perform public.crm_chat_ring(p_student, v_target, 'read', p_recipients);
  return v_target;
end $$;

-- Server-only, like the rest of the data layer.
do $$
declare f text;
begin
  foreach f in array array[
    'crm_chat_message_json(public.crm_chat_messages, uuid)',
    'crm_chat_ring(text, bigint, text, uuid[])',
    'crm_chat_context(text)',
    'crm_chat_page(text, uuid, bigint, bigint, integer)',
    'crm_chat_inbox(uuid, text[])',
    'crm_chat_post(text, uuid, text, text, uuid, text, uuid[])',
    'crm_chat_mark_read(text, uuid, text, bigint, uuid[])'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- --------------------------------------------------------------- realtime ---
-- A signed-in user may listen only to their own inbox. No INSERT policy:
-- browsers never broadcast, only the database rings. Paired with the project
-- setting "private channels only" (private_only = true).
drop policy if exists "crm chat: own inbox only" on realtime.messages;
create policy "crm chat: own inbox only" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'inbox:' || (select auth.uid())::text
  );
