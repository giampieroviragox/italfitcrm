-- Conversation list: the preview is the latest message that still exists.
-- Before, it was the message numbered `last_seq`: once that one was removed
-- (a cleanup, a student's data request) the conversation showed no preview.
-- Numbers are never reused, so `last_seq` itself stays as it is.
create or replace function public.crm_chat_inbox(p_user uuid, p_students text[])
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'studentId', t.student_id,
      'lastSeq', t.last_seq,
      'lastMessageAt', coalesce(
        (select m.created_at from public.crm_chat_messages m
          where m.student_id = t.student_id order by m.seq desc limit 1),
        t.last_message_at),
      'readSeq', coalesce(r.last_read_seq, 0),
      'unread', (select count(*) from public.crm_chat_messages m
        where m.student_id = t.student_id and m.seq > coalesce(r.last_read_seq, 0)
          and m.author_user_id <> p_user),
      'last', (select jsonb_build_object(
          'authorKind', m.author_kind, 'authorRecord', m.author_record,
          'mine', m.author_user_id = p_user, 'body', left(m.body, 160),
          'photo', m.photo_path is not null)
        from public.crm_chat_messages m
        where m.student_id = t.student_id
        order by m.seq desc limit 1))
    order by t.last_message_at desc nulls last, t.student_id), '[]'::jsonb)
  from public.crm_chat_threads t
  left join public.crm_chat_reads r on r.student_id = t.student_id and r.user_id = p_user
  where t.student_id = any (p_students)
    and exists (select 1 from public.crm_chat_messages m where m.student_id = t.student_id)
$$;

revoke all on function public.crm_chat_inbox(uuid, text[]) from public, anon, authenticated;
grant execute on function public.crm_chat_inbox(uuid, text[]) to service_role;
