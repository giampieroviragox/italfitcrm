-- The first photo remains in the existing columns so older clients can
-- still display it and the inbox keeps its photo indicator.
alter table public.crm_chat_messages
  add column if not exists photo_gallery jsonb;

alter table public.crm_chat_messages
  drop constraint if exists crm_chat_messages_photo_gallery_check;
alter table public.crm_chat_messages
  add constraint crm_chat_messages_photo_gallery_check check (
    photo_gallery is null or case when jsonb_typeof(photo_gallery) = 'array' then
      photo_path is not null
      and jsonb_array_length(photo_gallery) between 2 and 6
      and photo_gallery->0->>'path' is not distinct from photo_path
    else false end
  );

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
  || case when m.photo_gallery is null then '{}'::jsonb
     else jsonb_build_object('photos', (
       select jsonb_agg(jsonb_build_object('width', item->'width', 'height', item->'height') order by idx)
       from jsonb_array_elements(m.photo_gallery) with ordinality as files(item, idx)
     )) end
$$;

-- Preserve single-photo callers. A separate named argument makes gallery
-- requests fail explicitly on a database that has not applied this migration.
drop function if exists public.crm_chat_post(text, uuid, text, text, uuid, text, uuid[], jsonb);
create or replace function public.crm_chat_post(
  p_student text, p_author uuid, p_kind text, p_record text,
  p_client uuid, p_body text, p_recipients uuid[],
  p_photo jsonb default null, p_gallery jsonb default null)
returns jsonb language plpgsql volatile security invoker set search_path = '' as $$
declare
  saved public.crm_chat_messages;
  next_seq bigint;
  first_photo jsonb := p_photo;
  gallery jsonb;
begin
  insert into public.crm_chat_threads (student_id) values (p_student)
  on conflict (student_id) do nothing;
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

  if p_gallery is not null then
    if jsonb_typeof(p_gallery) <> 'array' then
      raise exception 'Gli allegati del messaggio non sono validi.' using errcode = 'PT400';
    end if;
    if jsonb_array_length(p_gallery) not between 2 and 6 or exists (
      select 1 from jsonb_array_elements(p_gallery) as files(item)
      where not coalesce(
        split_part(item->>'path', '/', 1) = p_student
        and split_part(item->>'path', '/', 2) like (p_author::text || '-' || p_client::text || '-%')
        and item->>'path' ~ '^[^/]+/[0-9a-f-]+\.(jpg|webp)$'
        and case when item->>'width' ~ '^[0-9]{1,4}$' and item->>'height' ~ '^[0-9]{1,4}$'
          then (item->>'width')::integer between 1 and 4096
            and (item->>'height')::integer between 1 and 4096
          else false end, false)
    ) or (select count(distinct item->>'path') from jsonb_array_elements(p_gallery) as files(item)) <> jsonb_array_length(p_gallery) then
      raise exception 'Gli allegati del messaggio non sono validi.' using errcode = 'PT400';
    end if;
    first_photo := p_gallery->0;
    gallery := p_gallery;
  end if;

  update public.crm_chat_threads
  set last_seq = last_seq + 1, last_message_at = now()
  where student_id = p_student
  returning last_seq into next_seq;

  insert into public.crm_chat_messages
    (student_id, seq, client_id, author_user_id, author_kind, author_record, body,
     photo_path, photo_width, photo_height, photo_gallery)
  values (p_student, next_seq, p_client, p_author, p_kind, p_record, p_body,
     first_photo->>'path', (first_photo->>'width')::integer,
     (first_photo->>'height')::integer, gallery)
  returning * into saved;

  insert into public.crm_chat_reads (student_id, user_id, reader_kind, last_read_seq)
  values (p_student, p_author, p_kind, next_seq)
  on conflict (student_id, user_id) do update
  set last_read_seq = greatest(public.crm_chat_reads.last_read_seq, excluded.last_read_seq),
      reader_kind = excluded.reader_kind, updated_at = now();

  perform public.crm_chat_ring(p_student, next_seq, 'message', p_recipients);
  return public.crm_chat_message_json(saved, p_author) || '{"duplicate": false}'::jsonb;
end $$;

revoke all on function public.crm_chat_message_json(public.crm_chat_messages, uuid) from public, anon, authenticated;
revoke all on function public.crm_chat_post(text, uuid, text, text, uuid, text, uuid[], jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.crm_chat_message_json(public.crm_chat_messages, uuid) to service_role;
grant execute on function public.crm_chat_post(text, uuid, text, text, uuid, text, uuid[], jsonb, jsonb) to service_role;
