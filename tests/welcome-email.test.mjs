import assert from "node:assert/strict";
import test from "node:test";
import { welcomeEmail } from "../src/modules/auth/welcome-email.ts";

const base = {
  firstName: "Giulia",
  program: "Hyrox",
  photo: "hyrox",
  link: "https://italfit.example.com/invito?access=abc&x=1",
  firstAccess: true,
  block: { number: 1, period: "19 dic 2026 – 15 gen 2027" },
  price: "47,00 €",
  renewsOn: "16 gen 2027",
  siteUrl: "https://italfit.example.com/",
};

test("the welcome email carries the link, the block and the renewal, in both versions", () => {
  const mail = welcomeEmail(base);
  assert.equal(mail.subject, "Si parte: Hyrox ti aspetta");
  for (const body of [mail.text, mail.html])
    for (const part of [
      "Giulia, sei dei nostri.",
      "Blocco 1",
      base.block.period,
      base.renewsOn,
      base.price,
    ])
      assert.ok(body.includes(part), part);
  assert.ok(mail.text.includes(base.link));
  assert.match(mail.html, /access=abc&amp;x=1/);
  // JPEG with a full address: Outlook shows neither WebP nor relative images.
  assert.match(
    mail.html,
    /https:\/\/italfit\.example\.com\/brand\/email\/hyrox\.jpg/,
  );
});

test("who already has an account is not asked for a password", () => {
  const mail = welcomeEmail({ ...base, firstAccess: false });
  assert.ok(!/Scegli la password|usare una sola volta/.test(mail.html));
  assert.match(mail.html, /Apri il programma/);
});

test("without a published block it says so, and names are escaped", () => {
  const mail = welcomeEmail({
    ...base,
    firstName: "<img src=x>",
    block: undefined,
  });
  assert.match(mail.html, /appena il team lo pubblica/);
  assert.ok(!mail.html.includes("<img src=x>"));
});
