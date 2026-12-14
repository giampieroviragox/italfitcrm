import type { Lesson } from "./fitness-model.ts";
import type { CrmState } from "./model.ts";

/**
 * Confirmation email of a new lesson in the gym, sent to the student when the
 * team enrolls them (decided by the user on 14/12/2026).
 */
const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
const when = (iso: string) =>
  new Intl.DateTimeFormat("it-IT", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Rome",
  }).format(new Date(iso));

export function lessonEmail(
  name: string,
  lesson: Pick<Lesson, "startsAt" | "durationMinutes" | "location" | "coach">,
  appUrl: string,
) {
  const greeting = name.trim() ? `Ciao ${name.trim()},` : "Ciao,";
  const date = when(lesson.startsAt);
  const rows: [string, string][] = [
    ["Quando", `${date} (${lesson.durationMinutes} minuti)`],
    ["Dove", `Team Italfit ${lesson.location}`],
    ["Coach", lesson.coach],
  ];
  const link = `${appUrl.replace(/\/$/, "")}/area-studente`;
  const subject = `Lezione confermata: ${date}`;
  const intro =
    "Il team ti ha iscritto a una lezione in sede. Trovi tutti i dettagli qui sotto e nella tua area.";
  return {
    subject,
    text: `${greeting}\n\n${intro}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\nLe tue lezioni: ${link}\n\nSe non puoi esserci, avvisa il team.\n\nTeam Italfit`,
    html: `<!doctype html>
<html lang="it">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background-color:#f4f4f5;color:#18181b;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden;background-color:#ffffff">
<tr><td bgcolor="#18181b" style="padding:16px 26px;background-color:#18181b">
<img src="${escapeHtml(appUrl.replace(/\/$/, ""))}/brand/team-italfit-email.png" alt="Team Italfit" width="72" height="74" style="display:block;border:0;color:#ffffff;font-size:13px">
</td></tr>
<tr><td style="padding:28px 26px 26px">
<p style="margin:0 0 10px;color:#a31620;font-size:12px;font-weight:bold;letter-spacing:1px">NUOVA LEZIONE</p>
<h1 style="margin:0 0 20px;font-size:26px;line-height:1.2">Lezione confermata</h1>
<p style="margin:0 0 9px;font-size:16px;line-height:1.6">${escapeHtml(greeting)}</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.6">${intro}</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;font-size:15px;line-height:1.6">
${rows.map(([k, v]) => `<tr><td style="padding:2px 16px 2px 0;color:#52525b">${k}</td><td style="padding:2px 0;font-weight:bold">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:8px;background-color:#a31620"><a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 20px;border-radius:8px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none">Vedi le tue lezioni</a></td></tr></table>
</td></tr>
<tr><td style="padding:16px 26px;border-top:1px solid #e4e4e7;color:#52525b;font-size:13px;line-height:1.6">Se non puoi esserci, avvisa il team il prima possibile.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}

/** Bookings created by this write, still active, of lessons not yet started. */
export function newBookings(
  before: CrmState,
  saved: CrmState,
  now = Date.now(),
) {
  // New bookings, and cancelled ones made active again.
  const active = new Set(
    (before.bookings ?? []).filter((b) => !b.cancelled).map((b) => b.id),
  );
  return (saved.bookings ?? []).flatMap((booking) => {
    if (active.has(booking.id) || booking.cancelled) return [];
    const lesson = saved.lessons?.find((l) => l.id === booking.lessonId);
    const student = saved.students.find((s) => s.id === booking.studentId);
    if (!lesson || lesson.cancelled || !student || student.archived) return [];
    if (Date.parse(lesson.startsAt) <= now) return [];
    return [{ booking, lesson, student }];
  });
}
