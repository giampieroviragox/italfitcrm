-- Chat photos are WebP where the browser can write it (about a third
-- smaller than JPEG for the same look), JPEG otherwise. Only the allowed
-- file name changes: "<student>/<author>-<client>.jpg" or ".webp".
alter table public.crm_chat_messages drop constraint if exists crm_chat_messages_content_check;
alter table public.crm_chat_messages add constraint crm_chat_messages_content_check check (
  char_length(body) <= 4000
  and (btrim(body) <> '' or photo_path is not null)
  and (
    photo_path is null
    or (
      split_part(photo_path, '/', 1) = student_id
      and photo_path ~ '^[^/]+/[0-9a-f-]+-[0-9a-f-]+\.(jpg|webp)$'
      and photo_width between 1 and 4096
      and photo_height between 1 and 4096
    )
  )
);
