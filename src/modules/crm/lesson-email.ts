import type { Lesson } from "./fitness-model.ts";
import { bookingCutoffHours } from "./booking-window.ts";
import { addDays, romeLocal } from "./fitness-logic.ts";
import type { LessonOpening, WeekSlot } from "./lesson-openings.ts";
import type { CrmState } from "./model.ts";
import { trainingVenues } from "./training-venues.ts";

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

interface EmailContent {
  subject: string;
  kicker: string;
  title: string;
  greeting: string;
  intro: string;
  rows: [string, string][];
  action: { label: string; link: string };
  footer: string;
}
/** The look of every email about the lessons, as text and HTML. */
function emailMessage(c: EmailContent, appUrl: string) {
  return {
    subject: c.subject,
    text: `${c.greeting}\n\n${c.intro}\n\n${c.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${c.action.label}: ${c.action.link}\n\n${c.footer}\n\nTeam Italfit`,
    html: `<!doctype html>
<html lang="it">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(c.subject)}</title></head>
<body style="margin:0;background-color:#f4f4f5;color:#18181b;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden;background-color:#ffffff">
<tr><td bgcolor="#18181b" style="padding:16px 26px;background-color:#18181b">
<img src="${escapeHtml(appUrl.replace(/\/$/, ""))}/brand/team-italfit-email.png" alt="Team Italfit" width="72" height="74" style="display:block;border:0;color:#ffffff;font-size:13px">
</td></tr>
<tr><td style="padding:28px 26px 26px">
<p style="margin:0 0 10px;color:#a31620;font-size:12px;font-weight:bold;letter-spacing:1px">${escapeHtml(c.kicker)}</p>
<h1 style="margin:0 0 20px;font-size:26px;line-height:1.2">${escapeHtml(c.title)}</h1>
<p style="margin:0 0 9px;font-size:16px;line-height:1.6">${escapeHtml(c.greeting)}</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.6">${escapeHtml(c.intro)}</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 22px;font-size:15px;line-height:1.6">
${c.rows.map(([k, v]) => `<tr><td valign="top" style="padding:2px 16px 2px 0;color:#52525b">${escapeHtml(k)}</td><td style="padding:2px 0;font-weight:bold">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:8px;background-color:#a31620"><a href="${escapeHtml(c.action.link)}" style="display:inline-block;padding:14px 20px;border-radius:8px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none">${escapeHtml(c.action.label)}</a></td></tr></table>
</td></tr>
<tr><td style="padding:16px 26px;border-top:1px solid #e4e4e7;color:#52525b;font-size:13px;line-height:1.6">${escapeHtml(c.footer)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}
const greet = (name: string) =>
  name.trim() ? `Ciao ${name.trim()},` : "Ciao,";
const studentLink = (appUrl: string, path = "") =>
  `${appUrl.replace(/\/$/, "")}/area-studente${path}`;

export function lessonEmail(
  name: string,
  lesson: Pick<Lesson, "startsAt" | "durationMinutes" | "location" | "coach">,
  appUrl: string,
  /** Who was waiting got the place of someone who cancelled. */
  fromWaitlist = false,
) {
  const date = when(lesson.startsAt);
  return emailMessage(
    {
      subject: fromWaitlist
        ? `Si è liberato un posto: ${date}`
        : `Lezione confermata: ${date}`,
      kicker: fromWaitlist ? "LISTA D’ATTESA" : "NUOVA LEZIONE",
      title: fromWaitlist ? "Sei dentro!" : "Lezione confermata",
      greeting: greet(name),
      intro: fromWaitlist
        ? "Si è liberato un posto e la tua iscrizione è confermata: eri in lista d’attesa per questa lezione."
        : "Il team ti ha iscritto a una lezione in sede. Trovi tutti i dettagli qui sotto e nella tua area.",
      rows: [
        ["Quando", `${date} (${lesson.durationMinutes} minuti)`],
        ["Dove", `Team Italfit ${lesson.location}`],
        ["Coach", lesson.coach],
      ],
      action: {
        label: "Vedi le tue lezioni",
        link: studentLink(appUrl, "/prenotazioni"),
      },
      footer: fromWaitlist
        ? `Se non puoi esserci, disdici dalla tua area fino a ${bookingCutoffHours} ore prima: dopo, la lezione si paga.`
        : "Se non puoi esserci, avvisa il team il prima possibile.",
    },
    appUrl,
  );
}

const dayMonth = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", ...options }).format(
    new Date(`${day}T12:00:00Z`),
  );
/** «21–27 dicembre», «28 dicembre – 3 gennaio». */
export function weekLabel(week: string) {
  const last = addDays(week, 6);
  const end = dayMonth(last, { day: "numeric", month: "long" });
  return week.slice(0, 7) === last.slice(0, 7)
    ? `${Number(week.slice(8))}–${end}`
    : `${dayMonth(week, { day: "numeric", month: "long" })} – ${end}`;
}

/** The week is open for this student: sent when their own turn comes. */
export function openingEmail(
  name: string,
  opening: Pick<LessonOpening, "week" | "venue">,
  slots: WeekSlot[],
  appUrl: string,
) {
  const days = new Map<string, string[]>();
  for (const slot of slots) {
    const [day, time] = romeLocal(slot.startsAt).split("T") as [string, string];
    days.set(day, [...(days.get(day) ?? []), time]);
  }
  const venue = trainingVenues[opening.venue];
  const week = weekLabel(opening.week);
  return emailMessage(
    {
      subject: `Lezioni a ${venue}: iscrizioni aperte per la settimana ${week}`,
      kicker: "NUOVE DISPONIBILITÀ",
      title: "Scegli le tue lezioni",
      greeting: greet(name),
      intro: `Sono uscite le disponibilità di ${venue} per la settimana ${week}. Da adesso puoi iscriverti.`,
      rows: [...days].map(([day, times]) => [
        dayMonth(day, { weekday: "long", day: "numeric" }),
        [...new Set(times)].join(" · "),
      ]),
      action: {
        label: "Iscriviti",
        link: studentLink(appUrl, "/prenotazioni"),
      },
      footer:
        "Se una lezione è al completo puoi metterti in lista d’attesa: se si libera un posto entri in automatico e ti scriviamo.",
    },
    appUrl,
  );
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
