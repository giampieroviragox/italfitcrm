import { createMcpHandler, getPublicOrigin, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { appUrl } from "@/lib/supabase/config";
import {
  applyDraftPlan,
  applyPlanEdits,
  mcpPlanFormat,
  mcpPlanTemplate,
  mcpPlanTemplates,
  mcpStudentIntake,
  mcpStudentPlan,
  mcpStudents,
} from "@/modules/crm/mcp-plans";
import {
  mcpChatMessages,
  mcpClientProfile,
  mcpPlansToPrepare,
} from "@/modules/crm/mcp-client";
import {
  chatAudience,
  chatAuthors,
  chatBody,
  chatMaxLength,
  staffSeesChat,
} from "@/modules/crm/chat";
import { mcpPrincipal, verifyMcpToken } from "@/modules/crm/server/mcp-auth";
import {
  postChatMessage,
  readChatContext,
  readChatPage,
} from "@/modules/crm/server/chat-store";
import type { CrmState } from "@/modules/crm/model";
import { HttpError } from "@/modules/crm/server/errors";
import {
  readCrm,
  readStudentDetail,
  writeCrm,
} from "@/modules/crm/server/repository";
import { validateStaffUpdate } from "@/modules/crm/server/validation";
import {
  projectState,
  requirePermission,
  requireStudent,
  staffScope,
} from "@/modules/crm/permissions";
import { guidedCategories } from "@/modules/crm/plan-cycles";

const readOnly = { readOnlyHint: true, openWorldHint: false } as const;
const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});

/** The CRM as the connected team member may see it (needs the plans permission). */
async function crmState(authInfo: Parameters<typeof mcpPrincipal>[0]) {
  const { userId, access } = mcpPrincipal(authInfo);
  const state = (await readCrm(userId)).state;
  const scope = staffScope(state, access.record_id);
  requirePermission(scope, "plans");
  return projectState(state, scope);
}

const text = (max: number) => z.string().max(max);
/** Guided block fields of an exercise. */
const levelsSchema = z
  .object({ base: text(500), advanced: text(500) })
  .describe(
    "Programmi guidati: prescrizione BASE e AVANZATO (variante, serie × ripetizioni, % di carico, note). Lo studente vede solo il suo livello.",
  );
const groupSchema = text(160).describe(
  'Superset, circuito, EMOM o finisher a cui appartiene, es. "Superset A · 4 giri · rec. 90"". Esercizi consecutivi con lo stesso gruppo vengono mostrati insieme.',
);
const liftSchema = z
  .object({
    name: text(100).min(1),
    factor: z.number().min(0.1).max(2).optional(),
  })
  .describe(
    'Esercizio a cui si riferiscono le percentuali, es. { name: "Back Squat" } o per un derivato { name: "Back Squat", factor: 0.8 }.',
  );
const testSchema = z
  .object({ rm: z.union([z.literal(1), z.literal(3), z.literal(5)]) })
  .describe(
    "Esercizio di test: il carico più alto con almeno rm ripetizioni diventa il massimale dello studente.",
  );
const blockSchema = {
  intro: text(20_000)
    .optional()
    .describe(
      "Programmi guidati: introduzione del blocco (legenda, zone, regole, sostituzioni).",
    ),
  weeks: z
    .array(
      z.object({
        week: z.number().int().min(1).max(52),
        title: text(200),
        guidance: text(4000),
      }),
    )
    .max(8)
    .optional()
    .describe("Titolo e obiettivo di ogni settimana del blocco."),
  loadBasis: z
    .object({
      rm: z.union([z.literal(1), z.literal(3), z.literal(5)]),
      factor: z.number().min(0.5).max(1.5),
    })
    .optional()
    .describe(
      "Come le percentuali diventano kg: massimale con rm ripetizioni × factor (es. 3RM × 1.07 = 1RM stimato; 5RM × 1).",
    ),
};
const exerciseSchema = z.object({
  id: text(100).optional(),
  name: text(200).describe("Nome dell’esercizio."),
  sets: z.number().int().min(1).max(20).describe("Serie, da 1 a 20."),
  reps: text(200).describe('Ripetizioni o durata, es. "8-10" o "45 s".'),
  restSeconds: z
    .number()
    .int()
    .min(0)
    .max(900)
    .describe("Recupero in secondi, da 0 a 900."),
  notes: text(2000).optional(),
  videoUrl: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .optional(),
  levels: levelsSchema.optional(),
  group: groupSchema.optional(),
  lift: liftSchema.optional(),
  test: testSchema.optional(),
});
const warmupSchema = z
  .array(
    exerciseSchema.omit({ levels: true, group: true, lift: true, test: true }),
  )
  .max(30);
const sessionSchema = z.object({
  id: text(100).optional(),
  name: text(200).min(1).describe("Nome della sessione."),
  week: z.number().int().min(1).max(52).optional(),
  day: text(40).optional().describe('Giorno, es. "Lunedì".'),
  kind: z.enum(["strength", "run"]).optional(),
  preparation: text(4000)
    .optional()
    .describe("Indicazioni per il Warm up o riscaldamento in testo."),
  warmup: warmupSchema
    .optional()
    .describe("Esercizi del Warm up, nell’ordine di esecuzione."),
  cooldown: text(4000).optional().describe("Defaticamento."),
  guidance: text(4000).optional().describe("Indicazioni per lo studente."),
  optional: z
    .boolean()
    .optional()
    .describe("Sessione opzionale: non conta nell'avanzamento."),
  duration: text(40).optional().describe('Durata, es. "60–75 min".'),
  exercises: z.array(exerciseSchema).max(30),
});
const programSchema = z.object({
  goal: text(300),
  startsOn: z.iso.date().describe("AAAA-MM-GG"),
  endsOn: z.iso.date().describe("AAAA-MM-GG, non prima di startsOn"),
  guidance: text(4000),
  paceZones: z.array(z.object({ name: text(80), pace: text(80) })).max(12),
});

// Read, change and write the CRM; one retry if it changed in between.
async function commitChange<T extends { state: CrmState }>(
  authInfo: Parameters<typeof mcpPrincipal>[0],
  change: (state: CrmState) => T,
  studentId?: string,
): Promise<T> {
  const { userId, access } = mcpPrincipal(authInfo);
  for (let attempt = 0; ; attempt++) {
    const current = await readCrm(userId);
    const scope = staffScope(current.state, access.record_id);
    requirePermission(scope, "plans");
    // A coach saves drafts only for the students they follow.
    if (studentId) requireStudent(scope, studentId);
    const result = change(current.state);
    try {
      await writeCrm(
        userId,
        current,
        validateStaffUpdate(current.state, result.state, access),
      );
      return result;
    } catch (error) {
      if (error instanceof HttpError && error.status === 409 && attempt < 1)
        continue;
      throw error;
    }
  }
}

const failure = (error: unknown) => ({
  ...json({
    salvato: false,
    motivo:
      error instanceof Error ? error.message : "Salvataggio non riuscito.",
  }),
  isError: true,
});

const origin = (request: Request | undefined) =>
  request ? getPublicOrigin(request) : appUrl().replace(/\/$/, "");
const planLink = (request: Request | undefined, id: string) =>
  `${origin(request)}/admin/piani/${encodeURIComponent(id)}`;
/** The page where a draft shows up: its client or its guided program. */
const ownerLink = (
  request: Request | undefined,
  plan: { studentId?: string; guidedCategory?: string },
) =>
  plan.studentId
    ? `${origin(request)}/admin/coaching-online/${encodeURIComponent(plan.studentId)}`
    : plan.guidedCategory
      ? `${origin(request)}/admin/programmi-guidati/${plan.guidedCategory}`
      : undefined;
const recipientSchema = z
  .union([
    z.object({
      studenteId: text(100)
        .min(1)
        .describe("ID del cliente del Coaching online (da cerca_studenti)."),
    }),
    z.object({
      programmaGuidato: z
        .enum(guidedCategories.map((c) => c.id) as [string, ...string[]])
        .describe("Programma guidato a cui appartiene il blocco."),
      blocco: z
        .number()
        .int()
        .min(1)
        .max(99)
        .optional()
        .describe("Numero del blocco (1, 2, …)."),
    }),
  ])
  .describe(
    "A chi appartiene la bozza: un cliente oppure un programma guidato. Obbligatorio per una nuova bozza.",
  );

const id = text(100).min(1);
const after = (label: string) =>
  id
    .nullable()
    .optional()
    .describe(
      `Inserisci dopo questo ${label} (ID). null = in testa; omesso = in fondo.`,
    );
const sessionFields = z.object({
  name: text(200).min(1).optional(),
  week: z.number().int().min(1).max(52).nullable().optional(),
  day: text(40).nullable().optional(),
  kind: z.enum(["strength", "run"]).nullable().optional(),
  preparation: text(4000).nullable().optional(),
  warmup: warmupSchema.nullable().optional(),
  cooldown: text(4000).nullable().optional(),
  guidance: text(4000).nullable().optional(),
  optional: z.boolean().nullable().optional(),
  duration: text(40).nullable().optional(),
});
const exerciseFields = z.object({
  name: text(200).min(1).optional(),
  sets: z.number().int().min(1).max(20).optional(),
  reps: text(200).optional(),
  restSeconds: z.number().int().min(0).max(900).optional(),
  notes: text(2000).optional(),
  videoUrl: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .nullable()
    .optional(),
  levels: levelsSchema.nullable().optional(),
  group: groupSchema.nullable().optional(),
  lift: liftSchema.nullable().optional(),
  test: testSchema.nullable().optional(),
});
const newExercise = exerciseSchema.omit({ id: true });
const editSchema = z.discriminatedUnion("tipo", [
  z.object({
    tipo: z.literal("piano"),
    title: text(200).min(1).optional(),
    description: text(4000).optional(),
    program: programSchema.nullable().optional(),
  }),
  z.object({
    tipo: z.literal("modifica_sessione"),
    sessioneId: id,
    campi: sessionFields.describe("Solo i campi da cambiare; null li svuota."),
  }),
  z.object({
    tipo: z.literal("aggiungi_sessione"),
    sessione: sessionSchema.omit({ id: true }).extend({
      exercises: z.array(newExercise).max(30),
    }),
    dopoSessioneId: after("sessione"),
  }),
  z.object({ tipo: z.literal("rimuovi_sessione"), sessioneId: id }),
  z.object({
    tipo: z.literal("sposta_sessione"),
    sessioneId: id,
    dopoSessioneId: id.nullable().describe("null = in testa."),
  }),
  z.object({
    tipo: z.literal("modifica_esercizio"),
    sessioneId: id,
    esercizioId: id,
    campi: exerciseFields.describe("Solo i campi da cambiare."),
  }),
  z.object({
    tipo: z.literal("aggiungi_esercizio"),
    sessioneId: id,
    esercizio: newExercise,
    dopoEsercizioId: after("esercizio"),
  }),
  z.object({
    tipo: z.literal("rimuovi_esercizio"),
    sessioneId: id,
    esercizioId: id,
  }),
  z.object({
    tipo: z.literal("sposta_esercizio"),
    sessioneId: id,
    esercizioId: id,
    versoSessioneId: id
      .optional()
      .describe("Sessione di destinazione, se diversa."),
    dopoEsercizioId: id.nullable().describe("null = in testa."),
  }),
]);

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "cerca_studenti",
      {
        title: "Cerca studenti",
        description:
          "Cerca gli studenti Team Italfit per nome e cognome. Senza testo li elenca tutti (fino a 50). Restituisce il totale, se l’elenco è completo e, per ogni studente, ID, tier, se il servizio piani è attivo, i cicli di 4 settimane già assegnati (inizio, fine, titolo) i programmi guidati che segue e se ha compilato il questionario iniziale (inviato, bozza o assente).",
        inputSchema: z.object({
          testo: z
            .string()
            .max(80)
            .optional()
            .describe("Nome e/o cognome, anche parziali."),
        }),
        annotations: readOnly,
      },
      async ({ testo }, ctx) =>
        json(mcpStudents(await crmState(ctx.http?.authInfo), testo ?? "")),
    );
    server.registerTool(
      "leggi_piano_studente",
      {
        title: "Leggi il piano di uno studente",
        description:
          "Restituisce un piano assegnato a uno studente (ciclo di 4 settimane) con il questionario di fine piano compilato dallo studente, il registro degli allenamenti svolti (serie, carichi, fatica e note) e le gare in programma. Con data (AAAA-MM-GG) restituisce il ciclo che comprende quel giorno, con mese (AAAA-MM) l'ultimo ciclo iniziato in quel mese, senza nessuno dei due il più recente. Usalo per preparare il piano successivo come bozza: il coach lo rivede prima della consegna.",
        inputSchema: z.object({
          studenteId: z.string().min(1).max(100),
          data: z.iso
            .date()
            .optional()
            .describe("Un giorno del ciclo, AAAA-MM-GG."),
          mese: z
            .string()
            .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Usa il formato AAAA-MM.")
            .optional(),
        }),
        annotations: readOnly,
      },
      async ({ studenteId, data, mese }, ctx) => {
        const state = await crmState(ctx.http?.authInfo);
        // The workout log is loaded for this one student, not for everyone.
        const detail = state.students.some((s) => s.id === studenteId)
          ? await readStudentDetail(studenteId)
          : null;
        return json(
          mcpStudentPlan(
            detail
              ? {
                  ...state,
                  students: state.students.map((s) =>
                    s.id === studenteId ? { ...s, ...detail.student } : s,
                  ),
                }
              : state,
            studenteId,
            data ?? mese,
          ),
        );
      },
    );
    server.registerTool(
      "leggi_questionario_iniziale",
      {
        title: "Leggi il questionario iniziale",
        description:
          "Restituisce il questionario iniziale del Coaching online compilato dallo studente nella sua area: età, città e lavoro, misure, tempo a disposizione, salute e infortuni, esperienza e attrezzatura, obiettivi, gare e massimali dichiarati, con le domande come etichette. Indica se è inviato o ancora in bozza. Usalo per preparare il primo piano di un cliente; per i piani successivi usa anche leggi_piano_studente.",
        inputSchema: z.object({ studenteId: z.string().min(1).max(100) }),
        annotations: readOnly,
      },
      async ({ studenteId }, ctx) => {
        const result = mcpStudentIntake(
          await crmState(ctx.http?.authInfo),
          studenteId,
        );
        return result.trovato
          ? json(result)
          : { ...json(result), isError: true };
      },
    );
    server.registerTool(
      "programmi_da_preparare",
      {
        title: "Programmi da preparare",
        description:
          "La lista «Da fare» del Coaching online: i clienti il cui prossimo piano di 4 settimane va preparato, dal più urgente. Per ognuno: studenteId, nome confidenziale, date del prossimo ciclo, numero del piano nel pacchetto (es. 3 di 6), se è in ritardo e il titolo dell’ultimo piano.",
        inputSchema: z.object({}),
        annotations: readOnly,
      },
      async (_input, ctx) =>
        json(mcpPlansToPrepare(await crmState(ctx.http?.authInfo))),
    );
    server.registerTool(
      "leggi_scheda_cliente",
      {
        title: "Leggi la scheda del cliente",
        description:
          "Tutto quello che serve per preparare il prossimo piano di un cliente: nome confidenziale (come lo chiama il coach), età, tier e servizi, proprietà della scheda (obiettivo, esperienza, disponibilità…), pacchetto in corso (piano N di M, piani rimanenti, date del prossimo ciclo), storico di pacchetti e cicli, massimali attuali e storici, gare passate e future, stato del questionario e note dello staff (anche il testo originale dei questionari importati dal Drive). Niente contatti né importi.",
        inputSchema: z.object({ studenteId: z.string().min(1).max(100) }),
        annotations: readOnly,
      },
      async ({ studenteId }, ctx) => {
        const state = await crmState(ctx.http?.authInfo);
        // Notes live with the detail of the one student, not in the whole CRM.
        const detail = state.students.some((s) => s.id === studenteId)
          ? await readStudentDetail(studenteId)
          : null;
        const result = mcpClientProfile(
          detail
            ? {
                ...state,
                students: state.students.map((s) =>
                  s.id === studenteId ? { ...s, ...detail.student } : s,
                ),
              }
            : state,
          studenteId,
        );
        return result.trovato
          ? json(result)
          : { ...json(result), isError: true };
      },
    );
    server.registerTool(
      "leggi_chat_studente",
      {
        title: "Leggi la chat del cliente",
        description:
          "Gli ultimi messaggi della chat tra il cliente e il team, dal più vecchio al più recente: data, autore (cliente o coach), testo e numero di foto. Leggila prima di preparare il nuovo piano: una settimana prima del rinnovo il cliente riceve la domanda «c’è qualcosa che vuoi dirmi?». Con primaDi (numero di un messaggio) legge i messaggi precedenti. La lettura non segna i messaggi come letti.",
        inputSchema: z.object({
          studenteId: z.string().min(1).max(100),
          limite: z
            .number()
            .int()
            .min(1)
            .max(200)
            .optional()
            .describe("Quanti messaggi, da 1 a 200 (predefinito 50)."),
          primaDi: z
            .number()
            .int()
            .min(1)
            .optional()
            .describe("Numero del messaggio: legge quelli precedenti."),
        }),
        annotations: readOnly,
      },
      async ({ studenteId, limite, primaDi }, ctx) => {
        const { userId, access } = mcpPrincipal(ctx.http?.authInfo);
        const context = await readChatContext(studenteId);
        if (!context.student || context.student.archived)
          return {
            ...json({ trovato: false, motivo: "Studente non trovato." }),
            isError: true,
          };
        if (!staffSeesChat(context, access.record_id))
          return {
            ...json({ trovato: false, motivo: "Non segui questo studente." }),
            isError: true,
          };
        const page = await readChatPage(studenteId, userId, {
          ...(primaDi ? { before: primaDi } : {}),
          limit: limite ?? 50,
        });
        return json({
          trovato: true,
          studente:
            `${context.student.firstName} ${context.student.lastName}`.trim(),
          messaggi: mcpChatMessages(
            page.messages,
            chatAuthors(context, page.messages),
          ),
          ...(page.messages.length
            ? { primoNumero: page.messages[0]!.seq }
            : {}),
        });
      },
    );
    server.registerTool(
      "invia_messaggio_chat",
      {
        title: "Scrivi in chat al cliente",
        description:
          "Scrive un messaggio nella chat del cliente a nome del membro del team collegato (il cliente vede il coach Giorgio Galbiati, come per ogni messaggio del team). Usalo per rispondere o scrivere al cliente SOLO dopo che l’admin ha approvato il testo esatto in questa conversazione. Leggi prima la chat con leggi_chat_studente. Se lo studente non ha ancora un account, vedrà il messaggio al primo accesso. Con lo stesso idInvio un nuovo tentativo non duplica il messaggio.",
        inputSchema: z.object({
          studenteId: z.string().min(1).max(100),
          testo: z
            .string()
            .min(1)
            .max(chatMaxLength)
            .describe("Il testo approvato dall’admin, in italiano."),
          idInvio: z
            .uuid()
            .optional()
            .describe(
              "UUID facoltativo: riusalo se ripeti lo stesso invio dopo un errore, così il messaggio non si duplica.",
            ),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: true,
        },
      },
      async ({ studenteId, testo, idInvio }, ctx) => {
        try {
          const { userId, access } = mcpPrincipal(ctx.http?.authInfo);
          const body = chatBody(testo);
          if (!body.ok)
            return {
              ...json({ inviato: false, motivo: body.error }),
              isError: true,
            };
          const context = await readChatContext(studenteId);
          if (!context.student || context.student.archived)
            return {
              ...json({ inviato: false, motivo: "Studente non trovato." }),
              isError: true,
            };
          if (!staffSeesChat(context, access.record_id))
            return {
              ...json({ inviato: false, motivo: "Non segui questo studente." }),
              isError: true,
            };
          const message = await postChatMessage({
            studentId: studenteId,
            author: { userId, kind: "staff", recordId: access.record_id },
            clientId: idInvio ?? crypto.randomUUID(),
            body: body.body,
            recipients: chatAudience(context),
          });
          const account = context.accounts.some(
            (a) => a.role === "student" && a.recordId === studenteId,
          );
          return json({
            inviato: true,
            giaInviato: message.duplicate,
            numero: message.seq,
            data: message.createdAt,
            studente:
              `${context.student.firstName} ${context.student.lastName}`.trim(),
            ...(account
              ? {}
              : {
                  nota: "Lo studente non ha ancora un account: leggerà il messaggio al primo accesso.",
                }),
            link: `${origin(ctx.http?.req)}/admin/chat/${encodeURIComponent(studenteId)}`,
          });
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "elenca_modelli_piano",
      {
        title: "Elenca i modelli di piano",
        description:
          "Elenca i piani non archiviati del CRM con stato, numero di sessioni e a chi appartengono (studenteId del cliente o programmaGuidato).",
        inputSchema: z.object({}),
        annotations: readOnly,
      },
      async (_input, ctx) =>
        json(mcpPlanTemplates(await crmState(ctx.http?.authInfo))),
    );
    server.registerTool(
      "leggi_modello_piano",
      {
        title: "Leggi un modello di piano",
        description:
          "Restituisce il contenuto completo di un modello di piano.",
        inputSchema: z.object({ modelloId: z.string().min(1).max(100) }),
        annotations: readOnly,
      },
      async ({ modelloId }, ctx) => {
        const plan = mcpPlanTemplate(
          await crmState(ctx.http?.authInfo),
          modelloId,
        );
        return plan
          ? json(plan)
          : {
              ...json({ trovato: false, motivo: "Modello non trovato." }),
              isError: true,
            };
      },
    );
    server.registerTool(
      "salva_bozza_piano",
      {
        title: "Salva una bozza di piano",
        description:
          "Salva nel CRM un piano di allenamento come BOZZA per un cliente del Coaching online (destinatario.studenteId) o come nuova versione di un programma guidato (destinatario.programmaGuidato). Senza modelloId crea una nuova bozza e il destinatario è obbligatorio; con modelloId sostituisce il contenuto di una bozza esistente (i piani pubblicati non si modificano). Consulta prima formato_piano. Non pubblica e non assegna: restituisce il link alla pagina del cliente o del programma, dove l’admin controlla, pubblica e assegna il ciclo di 4 settimane.",
        inputSchema: z.object({
          modelloId: text(100)
            .optional()
            .describe("ID di una bozza esistente da sostituire."),
          destinatario: recipientSchema.optional(),
          title: text(200).min(1).describe("Titolo del piano."),
          description: text(4000).describe("Descrizione, anche vuota."),
          program: programSchema.optional(),
          ...blockSchema,
          sessions: z.array(sessionSchema).max(52),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      async (input, ctx) => {
        try {
          const { plan, created } = await commitChange(
            ctx.http?.authInfo,
            (state) => applyDraftPlan(state, input, () => crypto.randomUUID()),
            input.destinatario && "studenteId" in input.destinatario
              ? input.destinatario.studenteId
              : undefined,
          );
          return json({
            salvato: true,
            nuovaBozza: created,
            modelloId: plan.id,
            titolo: plan.title,
            sessioni: plan.sessions.length,
            esercizi: plan.sessions.reduce(
              (total, session) => total + session.exercises.length,
              0,
            ),
            link:
              ownerLink(ctx.http?.req, plan) ??
              planLink(ctx.http?.req, plan.id),
            linkPiano: planLink(ctx.http?.req, plan.id),
            prossimiPassi: plan.guidedCategory
              ? "L’admin apre il programma guidato, controlla la bozza, la pubblica come Blocco N e la assegna agli iscritti che lo devono iniziare."
              : "L’admin apre la pagina del cliente, controlla la bozza e la pubblica: il cliente la trova nel suo prossimo ciclo di 4 settimane (data d’inizio proposta in automatico).",
          });
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "modifica_bozza_piano",
      {
        title: "Modifica una bozza di piano",
        description:
          "Applica modifiche mirate a una BOZZA esistente senza riscriverla tutta: dati del piano, aggiunta, modifica, rimozione o spostamento di sessioni ed esercizi. Leggi prima la bozza con leggi_modello_piano per ottenere gli ID. Le operazioni si applicano in ordine e tutte insieme: se una fallisce non viene salvato nulla. Solo le bozze sono modificabili; non pubblica e non assegna.",
        inputSchema: z.object({
          modelloId: id.describe("ID della bozza."),
          operazioni: z.array(editSchema).min(1).max(100),
        }),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      async ({ modelloId, operazioni }, ctx) => {
        try {
          const { plan, changes } = await commitChange(
            ctx.http?.authInfo,
            (state) =>
              applyPlanEdits(state, modelloId, operazioni, () =>
                crypto.randomUUID(),
              ),
          );
          return json({
            salvato: true,
            modelloId: plan.id,
            titolo: plan.title,
            modifiche: changes,
            sessioni: plan.sessions.length,
            link: planLink(ctx.http?.req, plan.id),
          });
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "formato_piano",
      {
        title: "Formato dei piani",
        description:
          "Descrive la struttura e i limiti che un piano deve rispettare per essere salvato nel CRM. Consultalo prima di preparare un piano.",
        inputSchema: z.object({}),
        annotations: readOnly,
      },
      async (_input, ctx) => {
        mcpPrincipal(ctx.http?.authInfo);
        return { content: [{ type: "text" as const, text: mcpPlanFormat }] };
      },
    );
  },
  {
    serverInfo: { name: "team-italfit-crm", version: "0.10.0" },
    instructions:
      "Strumenti del CRM Team Italfit per consultare clienti e piani di allenamento, salvare nuovi piani come bozze e modificare le bozze esistenti. Rispondi in italiano. Gli ID vanno ricavati dagli strumenti, mai inventati. I piani durano cicli di 4 settimane. Per preparare il prossimo piano di un cliente: 1) programmi_da_preparare (o cerca_studenti) per l’ID; 2) leggi_scheda_cliente (pacchetto e numero del piano, date del prossimo ciclo, massimali, gare, obiettivo, note dello staff); 3) leggi_questionario_iniziale; 4) leggi_piano_studente per l’ultimo piano con feedback di fine piano e registro degli allenamenti; 5) leggi_chat_studente per le richieste recenti; 6) formato_piano; 7) conferma con l’admin e salva_bozza_piano con il destinatario. Esprimi i carichi in percentuale dei massimali registrati (lift e loadBasis) così lo studente vede i kg. Per piccole modifiche usa modifica_bozza_piano invece di riscrivere il piano. Puoi scrivere e rispondere ai clienti con invia_messaggio_chat, ma solo dopo che l’admin ha approvato il testo esatto: mostralo prima e invia dopo il suo sì.",
  },
);

const authHandler = withMcpAuth(
  handler,
  (_request, bearer) => verifyMcpToken(bearer),
  { required: true },
);

export { authHandler as GET, authHandler as POST, authHandler as DELETE };
