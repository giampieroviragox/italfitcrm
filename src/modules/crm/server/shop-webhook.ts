import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CrmState, CrmStudent } from "../model";
import { formatDay, guidedLabel, levelLabel } from "../plan-cycles";
import { applyShopOrder, shopName, type ShopOrder } from "../shop-orders";
import { defaultCoachName } from "../student-coach";
import { studentAccess } from "../tier-access";
import { prepareTransition } from "../transition";
import { prepareAccessLink } from "./access-link";
import { sendAccessEmail } from "./access-email";
import { emailConfiguration, emailStatus } from "./email-config";
import { HttpError } from "./errors";
import { readCrm, writeCrm } from "./repository";

/** Coach of new website clients: the coach of the latest online package. */
function shopCoach(state: CrmState) {
  const latest = state.students
    .flatMap((s) => s.onlineSubscriptions ?? [])
    .filter((s) => state.admins.some((a) => a.id === s.coachId))
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
  return (
    latest?.coachId ??
    state.admins.find((a) => a.role !== "owner")?.id ??
    state.admins[0]?.id
  );
}

export interface ShopOrderOutcome {
  studentId: string;
  created: boolean;
  subscriptions: number;
  guided: number;
  unknown: string[];
  merchandise: number;
  invite: "sent" | "already" | "none" | "paused" | "disabled" | "failed";
}

/**
 * The automatic invite after a purchase is paused unless
 * SHOP_AUTO_INVITE=true (decided by the user on 14/12/2026): the team
 * invites new clients from their profile when ready.
 */
export const shopAutoInvite = () => process.env.SHOP_AUTO_INVITE === "true";

/** Who bought only merchandise has nothing to open in the student area. */
function needsAccount(state: CrmState, student: CrmStudent) {
  const services = studentAccess(state, student);
  return services.plans || services.lessons;
}

/**
 * Records a paid website order in the CRM and, for a client without an
 * account, sends the invite email at once when the automatic invite is on.
 * Safe to repeat: the same order adds nothing and an invited client is not
 * invited again.
 */
export async function applyPaidShopOrder(
  order: ShopOrder,
): Promise<ShopOrderOutcome> {
  const owner = await createAdminClient()
    .from("crm_access")
    .select("user_id, record_id")
    .eq("role", "owner")
    .eq("active", true)
    .limit(1)
    .single();
  if (owner.error || !owner.data)
    throw new Error("Nessun proprietario attivo.");
  const actor = { id: owner.data.record_id, name: shopName };
  let current = await readCrm(owner.data.user_id);
  let result;
  for (let attempt = 0; ; attempt++) {
    const coachId = shopCoach(current.state);
    if (!coachId) throw new Error("Nessun coach nel team.");
    result = applyShopOrder(current.state, order, {
      coachId,
      coachName: defaultCoachName,
      now: new Date(),
    });
    if (result.already && result.state === current.state) break;
    const buyerId = result.studentId;
    const buyer = result.state.students.find((s) => s.id === buyerId);
    const note = [
      result.created ? "Nuovo cliente dal sito" : "Nuovo acquisto dal sito",
      `(ordine n. ${order.id} del ${(order.paidOn ?? "").split("-").reverse().join("/")}).`,
      ...result.subscriptions.map(
        (s) =>
          `Abbonamento ${s.durationMonths} mesi registrato dal ${s.startsOn.split("-").reverse().join("/")}: controlla la data di inizio.`,
      ),
      ...result.guided.map(
        (g) =>
          `Programma guidato ${guidedLabel(g.category)} pagato: iscritto dal ${formatDay(g.startsOn)}, livello ${levelLabel(g.level)}.`,
      ),
      ...(result.unknown.length
        ? [
            `Prodotto non riconosciuto: ${result.unknown.join(", ")}. Controlla tier e abbonamento.`,
          ]
        : []),
      ...(result.merchandise.length
        ? [`Merchandising: ${result.merchandise.join(", ")}.`]
        : []),
      ...(!shopAutoInvite() &&
      buyer &&
      !buyer.access &&
      needsAccount(result.state, buyer)
        ? ["Invito non inviato: mandalo dalla scheda quando è pronto."]
        : []),
    ].join(" ");
    const next = result.already
      ? result.state
      : {
          ...result.state,
          students: result.state.students.map((s) =>
            s.id === buyerId
              ? {
                  ...s,
                  notes: [
                    ...(s.notes ?? []),
                    {
                      id: crypto.randomUUID(),
                      text: note,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : s,
          ),
        };
    try {
      await writeCrm(
        owner.data.user_id,
        current,
        prepareTransition(current.state, next, actor),
      );
      break;
    } catch (e) {
      if (e instanceof HttpError && e.status === 409 && attempt < 2) {
        current = await readCrm(owner.data.user_id);
        continue;
      }
      throw e;
    }
  }
  const student = result.state.students.find((s) => s.id === result.studentId)!;
  let invite: ShopOrderOutcome["invite"] = "already";
  if (!student.access && !student.accessDisabled) {
    if (!needsAccount(result.state, student)) invite = "none";
    else if (!shopAutoInvite()) invite = "paused";
    else if (!emailStatus().enabled) invite = "disabled";
    else
      try {
        const { link } = await prepareAccessLink(
          owner.data.user_id,
          "student",
          student,
        );
        await sendAccessEmail(
          emailConfiguration(),
          student.email,
          student.firstName,
          link,
        );
        invite = "sent";
      } catch (e) {
        console.error(
          "Invito dopo l’acquisto non inviato",
          (e as Error).message,
        );
        invite = "failed";
      }
  }
  return {
    studentId: student.id,
    created: result.created,
    subscriptions: result.subscriptions.length,
    guided: result.guided.length,
    unknown: result.unknown,
    merchandise: result.merchandise.length,
    invite,
  };
}
