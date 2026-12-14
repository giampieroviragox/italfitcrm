import "server-only";
import { after } from "next/server";
import { lessonEmail, newBookings } from "../lesson-email";
import type { CrmState } from "../model";
import { emailConfiguration, emailStatus } from "./email-config";

/**
 * After the team enrolls students in a lesson, each one receives the
 * confirmation email. Sent after the response; a failure is only logged.
 */
export function scheduleLessonEmails(before: CrmState, saved: CrmState) {
  const items = newBookings(before, saved);
  if (!items.length || !emailStatus().enabled) return;
  const config = emailConfiguration();
  after(async () => {
    for (const { booking, lesson, student } of items) {
      const message = lessonEmail(student.firstName, lesson, config.appUrl);
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.apiKey}`,
            "Content-Type": "application/json",
            // One email per booking, even if the write is retried.
            "Idempotency-Key": `italfit-lesson/${booking.id}`,
          },
          body: JSON.stringify({
            from: `Team Italfit <${config.from}>`,
            to: [student.email],
            ...message,
          }),
          signal: AbortSignal.timeout(15_000),
          cache: "no-store",
        });
        if (!response.ok)
          console.error("Email della lezione non inviata", response.status);
      } catch (e) {
        console.error("Email della lezione non inviata", (e as Error).message);
      }
    }
  });
}
