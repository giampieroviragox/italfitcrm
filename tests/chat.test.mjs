import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  chatAudience,
  chatAuthorKey,
  chatAuthors,
  studentChatMessages,
  chatBody,
  chatMessagePhotos,
  chatPhotoContentType,
  chatPhotoFormat,
  chatPhotoIndex,
  chatPhotoMaxCount,
  chatPhotoPath,
  chatPhotoSize,
  chatPollDelay,
  chatPreview,
  mergeChatMessages,
  chatCursor,
  chatInboxTopic,
  isChatClientId,
  isChatRing,
  staffSeesChat,
} from "../src/modules/crm/chat.ts";

const admins = [
  {
    id: "giorgio",
    name: "Giorgio Galbiati",
    email: "g@example.com",
    role: "owner",
    status: "active",
  },
  {
    id: "annalisa",
    name: "Annalisa",
    email: "a@example.com",
    role: "admin",
    status: "active",
    teamRole: "admin",
  },
  {
    id: "marta",
    name: "Marta",
    email: "m@example.com",
    role: "admin",
    status: "active",
    teamRole: "coach",
  },
  {
    id: "luca",
    name: "Luca",
    email: "l@example.com",
    role: "admin",
    status: "active",
    teamRole: "coach",
  },
];
const student = (extra = {}) => ({
  id: "anna",
  firstName: "Anna",
  lastName: "Test",
  email: "anna@example.com",
  status: "active",
  tierId: "online",
  joinedAt: "2026-10-01",
  coach: "Giorgio Galbiati",
  properties: {},
  ...extra,
});
const accounts = [
  { userId: "u-giorgio", role: "owner", recordId: "giorgio" },
  { userId: "u-annalisa", role: "admin", recordId: "annalisa" },
  { userId: "u-marta", role: "admin", recordId: "marta" },
  { userId: "u-luca", role: "admin", recordId: "luca" },
  { userId: "u-anna", role: "student", recordId: "anna" },
  // The context only carries the student's own account; a stray one is
  // ignored all the same.
  { userId: "u-bruno", role: "student", recordId: "bruno" },
];
const context = (extra = {}, assignments = []) => ({
  student: student(extra),
  assignments,
  admins,
  accounts,
});

test("the conversation reaches the student and the team that sees them", () => {
  assert.deepEqual(chatAudience(context()), [
    "u-anna",
    "u-annalisa",
    "u-giorgio",
  ]);
  // A coach sees it as reference coach, subscription coach or plan coach.
  assert.ok(chatAudience(context({ coach: "Marta" })).includes("u-marta"));
  assert.ok(
    chatAudience(
      context({
        onlineSubscriptions: [
          {
            id: "s",
            durationMonths: 3,
            startsOn: "2026-11-01",
            endsOn: "2027-01-31",
            coachId: "luca",
            price: 1,
            createdAt: "2026-11-01T10:00:00.000Z",
          },
        ],
      }),
    ).includes("u-luca"),
  );
  assert.ok(
    chatAudience(
      context({}, [
        {
          id: "a",
          studentId: "anna",
          planId: "p",
          month: "2026-11",
          coachId: "marta",
          createdAt: "2026-11-01T10:00:00.000Z",
          snapshot: { title: "Forza", description: "", sessions: [] },
        },
      ]),
    ).includes("u-marta"),
  );
  assert.ok(!chatAudience(context()).includes("u-bruno"));
});

test("team members outside the student's scope cannot open the conversation", () => {
  const c = context();
  assert.equal(staffSeesChat(c, "giorgio"), true);
  assert.equal(staffSeesChat(c, "annalisa"), true);
  assert.equal(staffSeesChat(c, "marta"), false);
  assert.equal(staffSeesChat(c, "luca"), false);
  assert.equal(staffSeesChat(c, "unknown"), false);
  assert.equal(staffSeesChat({ ...c, student: null }, "giorgio"), false);
  // Custom permissions without "Tutti gli studenti" narrow an admin too.
  const narrowed = {
    ...c,
    admins: admins.map((a) =>
      a.id === "annalisa" ? { ...a, permissions: ["plans"] } : a,
    ),
  };
  assert.equal(staffSeesChat(narrowed, "annalisa"), false);
});

const msg = (seq, extra = {}) => ({
  id: `m${seq}`,
  seq,
  clientId: `c${seq}`,
  authorKind: "student",
  authorRecord: "anna",
  mine: false,
  body: `Messaggio ${seq}`,
  createdAt: "2026-11-30T10:00:00.000Z",
  ...extra,
});
test("messages merge by number, in order, without duplicates", () => {
  const merged = mergeChatMessages(
    [msg(1), msg(3)],
    [msg(2), msg(3, { body: "aggiornato" })],
  );
  assert.deepEqual(
    merged.map((m) => m.seq),
    [1, 2, 3],
  );
  assert.equal(merged[2].body, "aggiornato");
  const same = [msg(1)];
  assert.equal(mergeChatMessages(same, []), same);
  // Without the doorbell the conversation re-reads within five seconds.
  assert.ok(chatPollDelay(false) < 5000);
  assert.ok(chatPollDelay(true) > chatPollDelay(false));
});

test("authors are only those who wrote, with the team member's name", () => {
  const authors = chatAuthors(context(), [
    msg(1),
    msg(2, { authorKind: "staff", authorRecord: "marta" }),
    msg(3, { authorKind: "staff", authorRecord: "giorgio" }),
    msg(4, { authorKind: "staff", authorRecord: "gone" }),
  ]);
  assert.deepEqual(Object.keys(authors).sort(), [
    "staff:giorgio",
    "staff:gone",
    "staff:marta",
    "student:anna",
  ]);
  assert.equal(authors["student:anna"].name, "Anna Test");
  assert.equal(authors["staff:marta"].name, "Marta");
  assert.equal(authors["staff:giorgio"].name, "Giorgio Galbiati");
  assert.ok(authors["staff:giorgio"].avatarUrl);
  assert.equal(authors["staff:gone"].name, "Team Italfit");
  // Never the team members who did not write.
  assert.equal(authors["staff:annalisa"], undefined);
  assert.equal(chatAuthorKey("staff", "x"), "staff:x");
  // No photo uploaded: initials only.
  assert.equal(authors["student:anna"].avatarUrl, undefined);
});

test("the student's profile photo goes with their messages", () => {
  const withPhoto = context({
    photo: { path: "anna/f1.jpg", updatedAt: "2026-11-30T10:00:00.000Z" },
  });
  const authors = chatAuthors(withPhoto, [msg(1)]);
  // Served by /api/foto with the conversation's own access rules; the
  // version in the URL changes with every upload.
  assert.equal(authors["student:anna"].avatarUrl, "/api/foto/anna?v=f1");
});

test("student chat uses the public coach identity for every staff message", () => {
  const messages = [
    msg(1),
    msg(2, { authorKind: "staff", authorRecord: "marta" }),
    msg(3, { authorKind: "staff", authorRecord: "giorgio" }),
  ];
  const { messages: visible, authors } = studentChatMessages(
    context(),
    messages,
  );
  assert.deepEqual(
    visible.map((message) => message.authorRecord),
    ["anna", "coach", "coach"],
  );
  assert.equal(authors["staff:coach"].name, "Giorgio Galbiati");
  assert.equal(authors["student:anna"].name, "Anna Test");
  assert.equal(authors["staff:marta"], undefined);
  assert.equal(messages[1].authorRecord, "marta");
});

test("archived or disabled students are not rung", () => {
  assert.deepEqual(chatAudience(context({ archived: true })), []);
  assert.ok(
    !chatAudience(context({ accessDisabled: true })).includes("u-anna"),
  );
});

test("message text is normalised and bounded", () => {
  assert.deepEqual(chatBody("  Ciao\r\ncoach  "), {
    ok: true,
    body: "Ciao\ncoach",
  });
  assert.equal(chatBody("a\n\n\n\n\n\nb").body, "a\n\n\nb");
  assert.equal(chatBody("x\u0000y‮z").body, "xyz");
  assert.equal(chatBody("   ").ok, false);
  assert.equal(chatBody(42).ok, false);
  assert.equal(chatBody("a".repeat(4000)).ok, true);
  assert.equal(chatBody("a".repeat(4001)).ok, false);
});

test("cursors, client IDs and doorbells are strictly checked", () => {
  assert.equal(chatCursor(null), undefined);
  assert.equal(chatCursor(""), undefined);
  assert.equal(chatCursor("42"), 42);
  for (const bad of ["-1", "1.5", "1e3", "abc", "9".repeat(16)])
    assert.throws(() => chatCursor(bad));
  assert.ok(isChatClientId(crypto.randomUUID()));
  assert.ok(!isChatClientId("not-a-uuid"));
  assert.ok(!isChatClientId(7));
  assert.ok(isChatRing({ studentId: "anna", seq: 3 }));
  assert.ok(!isChatRing({ studentId: "anna", seq: "3" }));
  assert.ok(!isChatRing(null));
  assert.equal(chatInboxTopic("u-1"), "inbox:u-1");
});

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261130090000_italfit_chat.sql",
    import.meta.url,
  ),
  "utf8",
);
test("chat tables and functions stay server-only", () => {
  for (const table of [
    "crm_chat_threads",
    "crm_chat_messages",
    "crm_chat_reads",
  ]) {
    assert.match(
      migration,
      new RegExp(`alter table public\\.${table} enable row level security`),
    );
    assert.match(
      migration,
      new RegExp(
        `revoke all on public\\.${table} from public, anon, authenticated`,
      ),
    );
  }
  const created = [
    ...migration.matchAll(/create or replace function public\.(\w+)\(/g),
  ].map((m) => m[1]);
  assert.ok(created.length >= 7);
  for (const name of created)
    assert.match(
      migration,
      new RegExp(`'${name}\\(`),
      `${name} must be revoked from clients and granted to service_role`,
    );
  assert.doesNotMatch(migration, /security definer/i);
  assert.doesNotMatch(migration, /grant [^;]* to (anon|authenticated)/i);
});

test("realtime: each user listens only to their own inbox and never broadcasts", () => {
  const policies = [...migration.matchAll(/create policy[\s\S]*?;/g)].map(
    (m) => m[0],
  );
  assert.equal(policies.length, 1);
  const [policy] = policies;
  assert.match(policy, /on realtime\.messages/);
  assert.match(policy, /for select to authenticated/);
  assert.match(
    policy,
    /realtime\.topic\(\)\) = 'inbox:' \|\| \(select auth\.uid\(\)\)::text/,
  );
  assert.match(policy, /extension = 'broadcast'/);
  // The doorbell carries the conversation and number, never the text.
  const ring = migration.slice(
    migration.indexOf("function public.crm_chat_ring"),
    migration.indexOf(
      "-- ------------------------------------------------------------------ reads",
    ),
  );
  assert.match(
    ring,
    /jsonb_build_object\('studentId', p_student, 'seq', p_seq\)/,
  );
  assert.doesNotMatch(ring, /body/);
});

const route = (path) =>
  readFileSync(new URL(`../src/app/api/chat/${path}`, import.meta.url), "utf8");
test("chat routes check origin on writes and access on every call", () => {
  for (const path of ["[studentId]/route.ts", "[studentId]/letto/route.ts"]) {
    const source = route(path);
    const post = source.slice(source.indexOf("export async function POST"));
    assert.match(post, /checkOrigin\(request\)/, path);
    assert.match(source, /requireChatAccess\(studentId\)/, path);
  }
  assert.match(route("route.ts"), /requireAccess\(false\)/);
  // Author and kind come from the session, never from the request body.
  const send = route("[studentId]/route.ts");
  assert.match(
    send,
    /author: \{ userId: user\.id, kind, recordId: access\.record_id \}/,
  );
  assert.doesNotMatch(send, /input\.(author|kind|record|recipients)/);
});

test("photos: optional caption, own path per author, sane size", () => {
  assert.deepEqual(chatBody("", { optional: true }), { ok: true, body: "" });
  assert.deepEqual(chatBody(undefined, { optional: true }), {
    ok: true,
    body: "",
  });
  assert.deepEqual(chatBody("  Guarda  ", { optional: true }), {
    ok: true,
    body: "Guarda",
  });
  assert.equal(chatBody("a".repeat(4001), { optional: true }).ok, false);
  // Without a photo the text is still required.
  assert.equal(chatBody("").ok, false);
  const author = crypto.randomUUID();
  const client = crypto.randomUUID();
  assert.equal(
    chatPhotoPath("anna", author, client),
    `anna/${author}-${client}.jpg`,
  );
  assert.deepEqual(chatPhotoSize("1600", "1200"), {
    width: 1600,
    height: 1200,
  });
  for (const [w, h] of [
    ["0", "10"],
    ["10", "5000"],
    ["1.5", "10"],
    [null, "10"],
    ["abc", "10"],
  ])
    assert.equal(chatPhotoSize(w, h), null);
  assert.equal(chatPreview({ body: "", photo: true }), "📷 Foto");
  assert.equal(
    chatPreview({ body: "Il mio\nsquat", photo: true }),
    "📷 Il mio squat",
  );
  assert.equal(chatPreview({ body: "Ciao" }), "Ciao");
});

const photos = readFileSync(
  new URL(
    "../supabase/migrations/20261130120000_italfit_chat_photos.sql",
    import.meta.url,
  ),
  "utf8",
);
test("chat photos stay private: no path to the browser, server-only functions", () => {
  // The photo must sit in its own conversation's folder.
  assert.match(photos, /split_part\(photo_path, '\/', 1\) = student_id/);
  assert.match(photos, /btrim\(body\) <> '' or photo_path is not null/);
  const json = photos.slice(
    photos.indexOf("function public.crm_chat_message_json"),
    photos.indexOf("function public.crm_chat_inbox"),
  );
  assert.match(json, /'width', m\.photo_width, 'height', m\.photo_height/);
  assert.doesNotMatch(json, /'path'/);
  assert.doesNotMatch(photos, /security definer/i);
  assert.doesNotMatch(photos, /grant [^;]* to (anon|authenticated)/i);
  assert.match(
    photos,
    /'crm_chat_post\(text, uuid, text, text, uuid, text, uuid\[\], jsonb\)'/,
  );
  assert.match(
    photos,
    /drop function if exists public\.crm_chat_post\(text, uuid, text, text, uuid, text, uuid\[\]\)/,
  );
});

test("photo routes check access before reading the file", () => {
  const send = route("[studentId]/foto/route.ts");
  const post = send.slice(send.indexOf("export async function POST"));
  assert.match(post, /checkOrigin\(request\)/);
  // Nobody outside the conversation gets to upload anything.
  assert.ok(
    post.indexOf("requireChatAccess(studentId)") <
      post.indexOf("request.formData()"),
  );
  // Path and author come from the session and the conversation.
  // The format comes from the file's bytes, checked by the server.
  assert.match(post, /const format = await checkChatPhoto\(file\)/);
  assert.match(
    post,
    /chatPhotoPath\(\s*studentId,\s*user\.id,\s*clientId,\s*format,\s*\{/,
  );
  assert.match(
    post,
    /author: \{ userId: user\.id, kind, recordId: access\.record_id \}/,
  );
  const read = route("[studentId]/foto/[messageId]/route.ts");
  assert.match(read, /requireChatAccess\(studentId\)/);
  assert.match(read, /chatPhotoOf\(studentId, messageId, index\)/);
  assert.match(read, /"Cache-Control": "private/);
});

test("conversation list previews the latest message that still exists", () => {
  const inbox = readFileSync(
    new URL(
      "../supabase/migrations/20261130140000_italfit_chat_inbox_last.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(inbox, /order by m\.seq desc limit 1\)\)/);
  assert.doesNotMatch(inbox, /m\.seq = t\.last_seq/);
  assert.match(
    inbox,
    /grant execute on function public\.crm_chat_inbox\(uuid, text\[\]\) to service_role/,
  );
  assert.doesNotMatch(inbox, /to (anon|authenticated)/);
});

test("a failed or duplicate album attempt only removes its unused uploads", () => {
  const send = route("[studentId]/foto/route.ts");
  const failure = send.slice(send.indexOf("} catch (error) {"));
  assert.match(send, /await Promise\.allSettled/);
  assert.match(
    send,
    /if \(message\.duplicate\)\s*await removeChatPhotos\(uploaded\)/,
  );
  assert.match(
    failure,
    /savedChatPhotoPaths\(\s*posting\.studentId,\s*posting\.clientId,?\s*\)/,
  );
  assert.match(
    failure,
    /removeChatPhotos\(\s*uploaded\.filter\(\(path\) => !saved\.has\(path\)\)/,
  );
});

test("chat albums keep attachment order and read legacy messages", () => {
  const portrait = { width: 600, height: 800 };
  const landscape = { width: 1000, height: 600 };
  assert.deepEqual(chatMessagePhotos({}), []);
  assert.deepEqual(chatMessagePhotos({ photo: portrait }), [portrait]);
  assert.deepEqual(
    chatMessagePhotos({ photo: portrait, photos: [portrait, landscape] }),
    [portrait, landscape],
  );
  assert.equal(chatPhotoIndex(null), 0);
  assert.equal(
    chatPhotoIndex(String(chatPhotoMaxCount - 1)),
    chatPhotoMaxCount - 1,
  );
  for (const value of ["", "-1", "1.0", "01", String(chatPhotoMaxCount)])
    assert.equal(chatPhotoIndex(value), null);
  const author = crypto.randomUUID();
  const client = crypto.randomUUID();
  const attempt = crypto.randomUUID();
  assert.equal(
    chatPhotoPath("anna", author, client, "webp", { attempt, index: 1 }),
    `anna/${author}-${client}-${attempt}-1.webp`,
  );
});

test("chat photos may be WebP: recognised by bytes, stored and served as such", () => {
  const webp = new Uint8Array([
    ...Buffer.from("RIFF"),
    0x10,
    0,
    0,
    0,
    ...Buffer.from("WEBP"),
  ]);
  assert.equal(chatPhotoFormat(webp), "webp");
  assert.equal(
    chatPhotoFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])),
    "jpg",
  );
  // PNG, GIF, HEIC and anything else are refused.
  assert.equal(chatPhotoFormat(new Uint8Array([0x89, 0x50, 0x4e, 0x47])), null);
  assert.equal(chatPhotoFormat(Buffer.from("GIF89a......")), null);
  assert.equal(chatPhotoFormat(new Uint8Array(2)), null);
  const author = crypto.randomUUID();
  const client = crypto.randomUUID();
  const path = chatPhotoPath("anna", author, client, "webp");
  assert.equal(path, `anna/${author}-${client}.webp`);
  assert.equal(chatPhotoContentType(path), "image/webp");
  assert.equal(
    chatPhotoContentType(chatPhotoPath("anna", author, client)),
    "image/jpeg",
  );
  const migration = readFileSync(
    new URL(
      "../supabase/migrations/20261130160000_italfit_chat_photo_webp.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const allowed = new RegExp(
    migration.match(/photo_path ~ '([^']+)'/)[1].replaceAll("\\\\", "\\"),
  );
  assert.ok(allowed.test(path));
  assert.ok(allowed.test(chatPhotoPath("anna", author, client)));
  assert.ok(!allowed.test(`anna/${author}-${client}.png`));
  assert.match(migration, /split_part\(photo_path, '\/', 1\) = student_id/);
});
