import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseConfigured } from "@/lib/supabase/config";
import {
  guidedSubscriptions,
  isLive,
  liveSubscription,
  latestSubscription,
  owedPayments,
  renewalShift,
  romeDay,
  stripeName,
  syncGuidedSubscription,
  type GuidedSubscription,
  type StripeSubscriptionData,
} from "../guided-subscriptions";
import type { CrmState, CrmStudent } from "../model";
import {
  formatDay,
  guidedCategories,
  guidedLabel,
  nextBlockNumber,
  periodLabel,
  type GuidedCategory,
} from "../plan-cycles";
import { defaultCoachName } from "../student-coach";
import { prepareTransition } from "../transition";
import { welcomeEmail } from "@/modules/auth/welcome-email";
import { euro } from "../money";
import { sendLinkEmail } from "./access-email";
import { prepareAccessLink } from "./access-link";
import { emailConfiguration, emailStatus } from "./email-config";
import { HttpError } from "./errors";
import { ownerAccount } from "./owner";
import { readGuidedScope, readStudentScope, writeCrm } from "./repository";
import {
  createCheckout,
  moveRenewal,
  readSubscription,
  keepCard,
  stripeReady,
  type Buyer,
} from "./stripe";

/** What the team reads on the record after a purchase. */
function purchaseNote(data: StripeSubscriptionData, duplicate: boolean) {
  return [
    `Abbonamento al programma guidato ${guidedLabel(data.category)} attivato su Stripe.`,
    ...(duplicate
      ? [
          "Attenzione: ha già un altro abbonamento attivo. Disdici e rimborsa su Stripe quello di troppo.",
        ]
      : []),
  ].join(" ");
}

/** The record a subscription belongs to: already linked, known or by email. */
async function buyerId(data: StripeSubscriptionData) {
  const { data: linked, error } = await createAdminClient()
    .from("crm_students")
    .select("id")
    .contains("payload", { guidedSubscriptions: [{ id: data.id }] })
    .limit(1);
  if (error) throw new HttpError(503, "Servizio non disponibile. Riprova.");
  return (
    linked[0]?.id ??
    data.buyer.studentId ??
    (await studentByEmail(data.buyer.email.trim().toLowerCase()))
  );
}

/** Writes a subscription read from Stripe; safe to repeat and in any order. */
async function saveSubscription(data: StripeSubscriptionData) {
  const owner = await ownerAccount();
  const actor = { id: owner.recordId, name: stripeName };
  // Stripe sends several notifications together: they meet on the same record.
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readGuidedScope(await buyerId(data), data.category);
    const result = syncGuidedSubscription(current.state, data, {
      coachName: defaultCoachName,
      now: new Date(),
    });
    if (result.state === current.state) return { ...result, owner };
    const known = current.state.students.some((s) =>
      s.guidedSubscriptions?.some((x) => x.id === data.id),
    );
    const next: CrmState = known
      ? result.state
      : {
          ...result.state,
          students: result.state.students.map((s) =>
            s.id === result.studentId
              ? {
                  ...s,
                  notes: [
                    ...(s.notes ?? []),
                    {
                      id: crypto.randomUUID(),
                      text: purchaseNote(data, result.duplicate),
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : s,
          ),
        };
    try {
      const saved = await writeCrm(
        owner.userId,
        current,
        prepareTransition(current.state, next, actor),
      );
      return { ...result, state: saved.state, owner };
    } catch (e) {
      if (!(e instanceof HttpError && e.status === 409)) throw e;
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }
  throw new Error("Il CRM è cambiato durante l’aggiornamento da Stripe.");
}

/**
 * Who subscribes is welcomed at once by email, with the link to choose the
 * password if they never entered (decided by the user on 19/12/2026 only for
 * these subscriptions: who buys something else is invited by the team).
 */
async function welcome(
  state: CrmState,
  studentId: string,
  subscription: GuidedSubscription,
  ownerUserId: string,
) {
  const student = state.students.find((s) => s.id === studentId)!;
  if (student.accessDisabled) return "disabled";
  if (!emailStatus().enabled) return "email-off";
  const firstAccess = student.access?.status !== "active";
  const config = emailConfiguration();
  const paid = subscription.payments.at(-1)?.assignmentId;
  const block = state.assignments?.find((a) => a.id === paid);
  try {
    const link = firstAccess
      ? (await prepareAccessLink(ownerUserId, "student", student)).link
      : `${config.appUrl}/area-studente/programma-guidato`;
    await sendLinkEmail(
      config,
      student.email,
      link,
      () =>
        welcomeEmail({
          firstName: student.firstName,
          program: guidedLabel(subscription.category),
          photo: subscription.category,
          link,
          firstAccess,
          ...(block
            ? {
                block: {
                  number: block.blockNumber ?? 1,
                  period: periodLabel(block),
                },
              }
            : {}),
          price: euro(subscription.price),
          renewsOn: formatDay(romeDay(subscription.periodEnd)),
          siteUrl: config.appUrl,
        }),
      fetch,
      firstAccess ? link : subscription.id,
    );
    return "sent";
  } catch (e) {
    console.error("Email di benvenuto non inviata", (e as Error).message);
    return "failed";
  }
}

/** Brings the CRM and the next charge in line with a Stripe subscription. */
export async function syncSubscription(
  id: string,
  options: {
    refunded?: Parameters<typeof readSubscription>[1];
    /** Set by the notice of a payment, which comes once. */
    paid?: boolean;
  } = {},
) {
  const data = await readSubscription(id, options.refunded);
  if (!data) return { ignored: true as const };
  const { state, studentId, newPayments, owner } = await saveSubscription(data);
  if (!studentId) return { ignored: true as const };
  const subscription = state.students
    .find((s) => s.id === studentId)!
    .guidedSubscriptions!.find((s) => s.id === id)!;
  if (options.paid && subscription.payments.length === 1) await keepCard(id);
  const shift = renewalShift(state, studentId, subscription);
  if (shift) await moveRenewal(id, shift.to);
  const entered = state.students.find((s) => s.id === studentId)!.access;
  const email =
    options.paid &&
    isLive(subscription) &&
    (subscription.payments.length === 1 || !entered)
      ? await welcome(
          state,
          studentId,
          shift ? { ...subscription, periodEnd: shift.to } : subscription,
          owner.userId,
        )
      : undefined;
  return {
    studentId,
    status: subscription.status,
    newPayments,
    ...(shift ? { renewalMoved: shift.reason } : {}),
    ...(email ? { email } : {}),
  };
}

/** Subscriptions in the CRM, without reading the rest of the records. */
async function storedSubscriptions() {
  const { data, error } = await createAdminClient()
    .from("crm_students")
    .select("list:payload->guidedSubscriptions")
    .not("payload->guidedSubscriptions", "is", null);
  if (error) throw new HttpError(503, "Servizio non disponibile. Riprova.");
  return data.flatMap((row) => {
    const list = guidedSubscriptions.safeParse(row.list);
    return list.success ? list.data : [];
  });
}

/**
 * Every morning: reads the live subscriptions again (a notification may be
 * lost), opens blocks paid before being published and moves the renewals
 * whose block is not ready.
 */
export async function reviewSubscriptions(
  which: (s: GuidedSubscription) => boolean = isLive,
) {
  if (!stripeReady()) return { checked: 0, moved: 0, failed: 0 };
  const list = (await storedSubscriptions()).filter(which);
  const run = { checked: list.length, moved: 0, failed: 0 };
  for (const { id } of list)
    try {
      const result = await syncSubscription(id);
      if ("renewalMoved" in result && result.renewalMoved) run.moved++;
    } catch (e) {
      run.failed++;
      console.error("Abbonamento non verificato", id, (e as Error).message);
    }
  return run;
}
/** After the team publishes a block: who already paid for it receives it. */
export function scheduleOwedBlocks(state: CrmState) {
  const owed = (s: GuidedSubscription) => owedPayments(s).length > 0;
  if (!state.students.some((s) => s.guidedSubscriptions?.some(owed))) return;
  after(async () => {
    try {
      await reviewSubscriptions(owed);
    } catch (e) {
      console.error("Blocchi pagati non assegnati", (e as Error).message);
    }
  });
}

/** Numbers of the published blocks of each program, without reading the CRM. */
async function publishedBlocks() {
  const { data, error } = await createAdminClient()
    .from("crm_plans")
    .select("category:payload->>guidedCategory,number:payload->>blockNumber")
    .eq("payload->>status", "published")
    .not("payload->>guidedCategory", "is", null);
  if (error) throw new HttpError(503, "Programmi non disponibili. Riprova.");
  return (id: GuidedCategory, number: number) =>
    data.some((p) => p.category === id && Number(p.number) === number);
}
/** Programs that can be bought: Stripe is set and Block 1 is out. */
export async function programsOnSale(): Promise<GuidedCategory[]> {
  if (!supabaseConfigured || !stripeReady()) return [];
  const published = await publishedBlocks();
  return guidedCategories.map((c) => c.id).filter((id) => published(id, 1));
}

/**
 * Online with the Stripe sandbox: a purchase costs nothing but gives a real
 * access, so only the team can buy, and who the team made try it.
 */
export const salesOnTrial = () =>
  Boolean(process.env.VERCEL) &&
  /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? "");
export interface Visitor {
  staff?: boolean;
  student?: Pick<CrmStudent, "guidedSubscriptions">;
}
export const mayBuy = (visitor: Visitor) =>
  !salesOnTrial() ||
  visitor.staff === true ||
  Boolean(visitor.student?.guidedSubscriptions?.length);
const notYet = "Gli abbonamenti non sono ancora disponibili.";

async function studentByEmail(email: string) {
  const { data, error } = await createAdminClient()
    .from("crm_students")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (error) throw new HttpError(503, "Servizio non disponibile. Riprova.");
  return data?.id;
}

/**
 * Opens the payment page. One program at a time, and only if the block the
 * buyer would receive is ready: nobody pays for an empty month.
 */
export async function startSubscription(
  category: GuidedCategory,
  form: Omit<Buyer, "studentId" | "customerId">,
  visitor: { staff?: boolean; studentId?: string },
) {
  const signedIn = visitor.studentId;
  if (!stripeReady() || (!signedIn && !mayBuy(visitor)))
    throw new HttpError(503, notYet);
  const published = await publishedBlocks();
  const id = signedIn ?? (await studentByEmail(form.email));
  if (!id) {
    if (!published(category, 1))
      throw new HttpError(409, "Questo programma non è ancora disponibile.");
    return createCheckout(category, form);
  }
  const { state } = await readStudentScope(id);
  const student = state.students.find((s) => s.id === id);
  if (!student) throw new HttpError(404, "Scheda non trovata.");
  if (signedIn && !mayBuy({ student })) throw new HttpError(503, notYet);
  const live = liveSubscription(student);
  if (live)
    throw new HttpError(
      409,
      signedIn && live.endsAt
        ? `Il tuo abbonamento a ${guidedLabel(live.category)} dura fino al ${formatDay(romeDay(live.endsAt))}: puoi riattivarlo dalla tua area o sceglierne uno nuovo da quel giorno.`
        : "Con questa email non si può attivare un altro abbonamento. Entra nella tua area per gestirlo.",
    );
  const track = (state.assignments ?? []).filter(
    (a) => a.studentId === id && a.guidedCategory === category,
  );
  if (!published(category, nextBlockNumber(track)))
    throw new HttpError(
      409,
      "Il tuo prossimo blocco di questo programma non è ancora pronto. Riprova tra qualche giorno.",
    );
  return createCheckout(category, {
    ...(signedIn
      ? {
          email: student.email,
          firstName: student.firstName,
          lastName: student.lastName,
          studentId: id,
        }
      : form),
    // Their Stripe profile only for who proved to be that person.
    ...(signedIn && latestSubscription(student)
      ? { customerId: latestSubscription(student)!.customerId }
      : {}),
  });
}
