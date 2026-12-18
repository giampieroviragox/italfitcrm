import assert from "node:assert/strict";
import test from "node:test";
import {
  advanceAmount,
  applyWalletCommand,
  isIndividualLesson,
  lessonPrice,
  lessonWallet,
  milanoPrivateCredit,
  paidAmount,
  remainingCredit,
} from "../src/modules/crm/lesson-wallet.ts";
import { studentChanges } from "../src/modules/crm/activity.ts";
import { studentProjection } from "../src/modules/crm/student-portal-model.ts";
import { validateStaffUpdate } from "../src/modules/crm/server/validation.ts";

const end = new Date("2026-11-02T18:00:00Z");
const owner = { role: "owner", record_id: "owner" };
const state = () => ({
  version: 1,
  students: ["a", "b", "c"].map((id) => ({
    id,
    firstName: id,
    lastName: "Test",
    email: `${id}@example.com`,
    status: "active",
    tierId: "online",
    joinedAt: "2026-10-01",
    coach: "",
    tags: [],
    properties: {},
  })),
  tiers: [{ id: "online", name: "Online", description: "", archived: false }],
  properties: [],
  admins: [
    {
      id: "owner",
      name: "Owner",
      email: "owner@example.com",
      role: "owner",
      status: "active",
    },
  ],
  lessons: [
    {
      id: "l",
      title: "Forza",
      startsAt: "2026-11-02T17:00:00Z",
      durationMinutes: 60,
      capacity: 8,
      coach: "Coach",
      location: "Milano",
      cancelled: false,
    },
  ],
  bookings: ["a", "b", "c"].map((id) => ({
    id,
    studentId: id,
    lessonId: "l",
    createdAt: "2026-11-01T10:00:00Z",
    cancelled: false,
  })),
});
const command = ({
  attending = ["a", "b"],
  venue = "milano",
  creditId,
} = {}) => ({
  action: "settle",
  lessonId: "l",
  venue,
  roster: ["a", "b", "c"].map((id) => ({
    bookingId: id,
    present: attending.includes(id),
    ...(id === "a" && creditId ? { creditId } : {}),
  })),
});
const purchase = () =>
  applyWalletCommand(
    state(),
    {
      action: "credit",
      studentId: "a",
      credit: milanoPrivateCredit,
    },
    end,
  );

test("tariffe per sede e presenti, con prezzo manuale solo dove manca il listino", () => {
  assert.deepEqual(
    Array.from({ length: 8 }, (_, n) => lessonPrice("milano", n + 1, 60)),
    [7000, 5000, 4000, 3500, 3000, 2500, 2500, 2500],
  );
  assert.deepEqual(
    Array.from({ length: 8 }, (_, n) => lessonPrice("monza", n + 1, 60)),
    [4000, 2500, 2000, 1500, 1500, 1500, 1500, undefined],
  );
  const input = state();
  input.lessons[0].durationMinutes = 45;
  assert.throws(() => applyWalletCommand(input, command(), end), /tariffa/);
  const priced = applyWalletCommand(
    input,
    { ...command(), manualPrice: 4200 },
    end,
  );
  assert.equal(priced.students[0].lessonWallet.lessons[0].price, 4200);
});

test("il consuntivo congela il prezzo sui presenti ed esclude assenti, duplicati e lezioni in corso", () => {
  const input = state();
  assert.throws(
    () => applyWalletCommand(input, command(), new Date(+end - 1)),
    /dopo la fine/,
  );
  assert.throws(
    () =>
      applyWalletCommand(
        input,
        { ...command(), roster: command().roster.slice(0, 2) },
        end,
      ),
    /iscritti sono cambiati/,
  );
  const result = applyWalletCommand(input, command(), end);
  assert.equal(result.lessons[0].settlement.participants, 2);
  assert.equal(result.students[0].lessonWallet.lessons[0].price, 5000);
  assert.equal(result.students[1].lessonWallet.lessons[0].participants, 2);
  assert.equal(result.students[2].lessonWallet, undefined);
  assert.throws(
    () => applyWalletCommand(result, command(), end),
    /non è disponibile/,
  );
});

test("una fascia con più presenti è a listino, con uno solo vale come individuale", () => {
  const input = purchase();
  input.lessons[0].availability = { adminId: "owner" };
  const credit = input.students[0].lessonWallet.credits[0];
  assert.throws(
    () => applyWalletCommand(input, command({ creditId: credit.id }), end),
    /con più persone si paga a parte/,
  );
  // Con più presenti il prezzo della fascia resta quello di listino.
  const group = applyWalletCommand(
    input,
    { ...command(), manualPrice: 100 },
    end,
  );
  assert.equal(group.students[0].lessonWallet.lessons[0].price, 5000);
  const { lessonWallet: wallet } = applyWalletCommand(
    input,
    command({ creditId: credit.id, attending: ["a"] }),
    end,
  ).students[0];
  assert.equal(remainingCredit(wallet, credit), 600);
  assert.equal(isIndividualLesson(wallet.lessons[0]), true);
});

test("una lezione del calendario con un solo presente scala dal pacchetto", () => {
  const input = purchase();
  const credit = input.students[0].lessonWallet.credits[0];
  const solo = { creditId: credit.id, attending: ["a"] };
  const done = applyWalletCommand(input, command(solo), end);
  const wallet = done.students[0].lessonWallet;
  assert.equal(remainingCredit(wallet, credit), 600);
  assert.equal(wallet.lessons[0].price, 0);
  assert.equal(wallet.lessons[0].creditId, credit.id);
  assert.equal(wallet.lessons[0].allocatedPrice, 6818);
  assert.equal(isIndividualLesson(wallet.lessons[0]), true);
  assert.ok(lessonWallet.safeParse(wallet).success);
  // Con l'amica si paga a parte: il pacchetto non si tocca.
  assert.throws(
    () =>
      applyWalletCommand(
        input,
        command({ creditId: credit.id, attending: ["a", "b"] }),
        end,
      ),
    /con più persone si paga a parte/,
  );
  const pair = applyWalletCommand(
    input,
    { ...command(), manualPrice: 4500 },
    end,
  );
  assert.equal(pair.students[0].lessonWallet.lessons[0].price, 4500);
  assert.equal(pair.students[1].lessonWallet.lessons[0].price, 4500);
  assert.equal(remainingCredit(pair.students[0].lessonWallet, credit), 660);
  // Sede sbagliata, pacchetto altrui o pacchetto dimenticato: errore.
  assert.throws(
    () => applyWalletCommand(input, command({ ...solo, venue: "monza" }), end),
    /non copre/,
  );
  assert.throws(
    () =>
      applyWalletCommand(
        input,
        command({ creditId: "altro", attending: ["a"] }),
        end,
      ),
    /non copre/,
  );
  assert.throws(
    () => applyWalletCommand(input, command({ attending: ["a"] }), end),
    /ha un pacchetto/,
  );
  // Scelta esplicita: a parte, al prezzo deciso.
  const apart = applyWalletCommand(
    input,
    { ...command({ attending: ["a"] }), manualPrice: 6000 },
    end,
  ).students[0].lessonWallet;
  assert.equal(apart.lessons[0].price, 6000);
  assert.equal(remainingCredit(apart, credit), 660);
});

test("il pagamento previsto resta al team e non arriva allo studente", () => {
  const input = state();
  input.lessons[0].startsAt = "2090-11-02T17:00:00Z";
  input.lessons[0].billing = { from: "price", price: 4500 };
  const [lesson] = studentProjection(input, "a").lessons;
  assert.equal(lesson.id, "l");
  assert.equal("billing" in lesson, false);
});

test("un pacchetto già in corso entra incassato e con le ore già usate", () => {
  const sell = (credit) =>
    applyWalletCommand(
      state(),
      {
        action: "credit",
        studentId: "a",
        credit: { ...milanoPrivateCredit, ...credit },
      },
      end,
    ).students[0].lessonWallet;
  const wallet = sell({
    purchasedOn: "2026-09-10",
    paid: true,
    usedBefore: 240,
  });
  const [credit] = wallet.credits;
  assert.equal(remainingCredit(wallet, credit), 420);
  assert.equal(paidAmount(credit), 75_000);
  assert.equal(credit.payments[0].date.slice(0, 10), "2026-09-10");
  assert.equal(credit.expiresAt, "2027-09-10");
  assert.ok(lessonWallet.safeParse(wallet).success);
  assert.throws(() => sell({ purchasedOn: "2026-11-03" }), /futuro/);
  assert.throws(() => sell({ usedBefore: 661 }), /superano/);
});

test("dal profilo si toglie, si scala o si cambia il prezzo di una lezione contata", () => {
  const counted = applyWalletCommand(purchase(), command(), end);
  const credit = counted.students[0].lessonWallet.credits[0];
  const edit = (s, change, studentId = "a") =>
    applyWalletCommand(
      s,
      { action: "lesson", studentId, lessonId: "l", change },
      end,
    );
  // Il team può scalare dal pacchetto anche una lezione di gruppo.
  const scaled = edit(counted, { to: "pack", creditId: credit.id });
  const wallet = scaled.students[0].lessonWallet;
  assert.equal(remainingCredit(wallet, credit), 600);
  assert.equal(wallet.lessons[0].price, 0);
  assert.equal(scaled.students[1].lessonWallet.lessons[0].price, 5000);
  // Tolta: l'ora torna nel pacchetto e gli altri non cambiano.
  const removed = edit(scaled, { to: "removed" });
  assert.deepEqual(removed.students[0].lessonWallet.lessons, []);
  assert.equal(remainingCredit(removed.students[0].lessonWallet, credit), 660);
  assert.equal(removed.students[1].lessonWallet.lessons.length, 1);
  assert.equal(removed.lessons[0].settlement.participants, 1);
  assert.throws(() => edit(removed, { to: "removed" }), /non è più/);
  const cheaper = edit(scaled, { to: "price", price: 2000 });
  assert.equal(cheaper.students[0].lessonWallet.lessons[0].price, 2000);
  assert.equal(cheaper.students[0].lessonWallet.lessons[0].creditId, undefined);
  // Se era già pagata, i soldi diventano un acconto e saldano la voce dopo.
  const paid = applyWalletCommand(
    counted,
    {
      action: "payment",
      studentId: "a",
      category: "lesson",
      targetId: "l",
      amount: 3000,
    },
    end,
  );
  const halved = edit(paid, { to: "price", price: 1000 }).students[0]
    .lessonWallet;
  assert.equal(paidAmount(halved.lessons[0]), 1000);
  // I 20 € in più vanno al pacchetto ancora da pagare.
  assert.equal(paidAmount(halved.credits[0]), 2000);
  assert.equal(advanceAmount(halved), 0);
  for (const next of [scaled, removed, cheaper])
    assert.ok(lessonWallet.safeParse(next.students[0].lessonWallet).success);
});

test("le ore del pacchetto si aggiungono o si tolgono a mano, con un motivo", () => {
  const input = purchase();
  const creditId = input.students[0].lessonWallet.credits[0].id;
  const adjust = (s, amount, reason = "Aveva avvisato") =>
    applyWalletCommand(
      s,
      { action: "adjust", studentId: "a", creditId, amount, reason },
      end,
      "Giorgio",
    );
  const left = (s) =>
    remainingCredit(
      s.students[0].lessonWallet,
      s.students[0].lessonWallet.credits[0],
    );
  const more = adjust(input, 60);
  assert.equal(left(more), 720);
  const less = adjust(more, -120, "Errore");
  assert.equal(left(less), 600);
  const [first] = less.students[0].lessonWallet.credits[0].adjustments;
  assert.equal(first.by, "Giorgio");
  assert.throws(() => adjust(less, -601), /più ore di quelle rimaste/);
  assert.ok(lessonWallet.safeParse(less.students[0].lessonWallet).success);
  const changes = studentChanges(input, less, less.students[0]);
  assert.deepEqual(
    changes.map((c) => [c.text, c.details[0].split(" · ").at(-1)]),
    [
      ["Pacchetto corretto", "+1 ore"],
      ["Pacchetto corretto", "−2 ore"],
    ],
  );
});

test("gli incassi parziali non sovrascrivono il prezzo e non possono superare il residuo", () => {
  const input = applyWalletCommand(state(), command(), end);
  const payment = {
    action: "payment",
    studentId: "a",
    category: "lesson",
    targetId: "l",
    amount: 3000,
  };
  const partial = applyWalletCommand(input, payment, end);
  assert.equal(paidAmount(partial.students[0].lessonWallet.lessons[0]), 3000);
  assert.throws(
    () => applyWalletCommand(partial, payment, end),
    /saldo residuo/,
  );
  const full = applyWalletCommand(partial, { ...payment, amount: 2000 }, end);
  assert.equal(paidAmount(full.students[0].lessonWallet.lessons[0]), 5000);
});

test("il wallet è privato e scrivere la scheda attraverso il CRM non lo modifica", () => {
  const saved = applyWalletCommand(purchase(), command(), end);
  const payload = structuredClone(saved);
  payload.students[0].lessonWallet = { credits: [], lessons: [] };
  payload.students[2].lessonWallet = saved.students[0].lessonWallet;
  const edited = validateStaffUpdate(saved, payload, owner);
  assert.deepEqual(
    edited.students[0].lessonWallet,
    saved.students[0].lessonWallet,
  );
  assert.equal(edited.students[2].lessonWallet, undefined);
  assert.deepEqual(
    studentProjection(saved, "a").lessonWallet,
    saved.students[0].lessonWallet,
  );
  assert.equal(studentProjection(saved, "c").lessonWallet, undefined);
  payload.lessons[0].durationMinutes = 90;
  assert.throws(() => validateStaffUpdate(saved, payload, owner), /già chiusa/);
});

test("il pacchetto scade di default dopo un anno, modificabile alla vendita e dopo", async () => {
  const {
    applyWalletCommand,
    defaultExpiry,
    creditExpired,
    milanoPrivateCredit,
  } = await import("../src/modules/crm/lesson-wallet.ts");
  assert.equal(defaultExpiry("2026-11-18T10:00:00.000Z"), "2027-11-18");
  assert.equal(defaultExpiry("2028-02-29T10:00:00.000Z"), "2029-02-28");
  // Mezzanotte italiana: vale il giorno di Roma, non quello UTC.
  assert.equal(defaultExpiry("2026-12-31T23:30:00.000Z"), "2028-01-01");
  const base = {
    version: 1,
    tiers: [],
    properties: [],
    admins: [],
    students: [
      {
        id: "s1",
        firstName: "TEST",
        lastName: "Scadenza",
        email: "s1@example.com",
        status: "active",
        tierId: "t",
        joinedAt: "2026-11-01",
        coach: "",
        properties: {},
      },
    ],
  };
  const now = new Date("2026-11-18T10:00:00.000Z");
  const sold = applyWalletCommand(
    base,
    { action: "credit", studentId: "s1", credit: milanoPrivateCredit },
    now,
  );
  const credit = sold.students[0].lessonWallet.credits[0];
  assert.equal(credit.expiresAt, "2027-11-18");
  // Scelta a mano alla vendita, mai nel passato.
  const custom = applyWalletCommand(
    base,
    {
      action: "credit",
      studentId: "s1",
      credit: { ...milanoPrivateCredit, expiresAt: "2027-06-30" },
    },
    now,
  );
  assert.equal(
    custom.students[0].lessonWallet.credits[0].expiresAt,
    "2027-06-30",
  );
  assert.throws(
    () =>
      applyWalletCommand(
        base,
        {
          action: "credit",
          studentId: "s1",
          credit: { ...milanoPrivateCredit, expiresAt: "2026-11-17" },
        },
        now,
      ),
    /passato/,
  );
  // Si cambia dopo; il pacchetto scaduto resta usabile ma risulta scaduto.
  const moved = applyWalletCommand(
    sold,
    {
      action: "expiry",
      studentId: "s1",
      creditId: credit.id,
      expiresAt: "2028-01-31",
    },
    now,
  );
  assert.equal(
    moved.students[0].lessonWallet.credits[0].expiresAt,
    "2028-01-31",
  );
  assert.throws(
    () =>
      applyWalletCommand(
        sold,
        {
          action: "expiry",
          studentId: "s1",
          creditId: "nope",
          expiresAt: "2028-01-31",
        },
        now,
      ),
    /non trovato/,
  );
  assert.equal(creditExpired({ expiresAt: "2027-11-18" }, "2027-11-18"), false);
  assert.equal(creditExpired({ expiresAt: "2027-11-18" }, "2027-11-19"), true);
  assert.equal(creditExpired({}, "2090-01-01"), false);
});
