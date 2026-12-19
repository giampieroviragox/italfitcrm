import { escapeHtml, logoPath } from "./email-template.ts";

export interface WelcomeEmail {
  firstName: string;
  /** «Hyrox» */
  program: string;
  /** File in `public/brand/email`, the program's ID. */
  photo: string;
  /** Personal link to choose the password, or the program for who has one. */
  link: string;
  /** The link opens the first access: it expires and works once. */
  firstAccess: boolean;
  /** Block given now; missing while the team publishes it. */
  block?: { number: number; period: string };
  price: string;
  renewsOn: string;
  siteUrl: string;
}

const font =
  "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const red = "#c5262d";

/** Sent once to who subscribes to a guided program. */
export function welcomeEmail(w: WelcomeEmail) {
  const name = w.firstName.trim();
  const title = name ? `${name}, sei dei nostri.` : "Sei dei nostri.";
  const intro = w.block
    ? `Il tuo abbonamento a ${w.program} è attivo e il Blocco ${w.block.number} è già pronto.`
    : `Il tuo abbonamento a ${w.program} è attivo. Il tuo blocco è in arrivo: lo trovi nella tua area appena il team lo pubblica.`;
  const button = w.firstAccess
    ? "Scegli la password ed entra"
    : "Apri il programma";
  const steps: [string, string][] = [
    w.firstAccess
      ? ["Scegli la password", "Bastano almeno 8 caratteri."]
      : ["Entra nella tua area", "Con la password che usi già."],
    [
      "Apri «Programma guidato»",
      "Trovi le quattro settimane, sessione per sessione.",
    ],
    [
      "Registra i tuoi allenamenti",
      "Carichi e sensazioni restano nel tuo storico.",
    ],
  ];
  const rows: [string, string][] = [
    ["Programma", w.program],
    ...(w.block
      ? ([[`Blocco ${w.block.number}`, w.block.period]] as [string, string][])
      : []),
    ["Prossimo rinnovo", `${w.renewsOn}, ${w.price}`],
  ];
  const manage =
    "Si rinnova ogni 4 settimane. Cambi carta o disdici quando vuoi dalla tua area, in «Pagamenti».";
  const expiry = w.firstAccess
    ? "Il link è personale, scade e si può usare una sola volta. Se è scaduto, usa «Password dimenticata» nella pagina di accesso."
    : "";
  const help = "Serve una mano? Scrivi a info@teamitalfit.com.";
  const subject = `Si parte: ${w.program} ti aspetta`;
  const site = w.siteUrl.replace(/\/$/, "");
  const href = escapeHtml(w.link);
  const image = escapeHtml(`${site}/brand/email/${w.photo}.jpg`);
  const logo = escapeHtml(site + logoPath);
  const cell = `${font};font-size:15px;line-height:1.5`;
  return {
    subject,
    text: [
      title,
      intro,
      `${button}: ${w.link}`,
      steps.map(([t, d], i) => `${i + 1}. ${t}. ${d}`).join("\n"),
      rows.map(([k, v]) => `${k}: ${v}`).join("\n"),
      manage,
      ...(expiry ? [expiry] : []),
      help,
      "Team Italfit",
    ].join("\n\n"),
    html: `<!doctype html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(subject)}</title>
<style>
@media (max-width:480px){.pad{padding-left:22px!important;padding-right:22px!important}.title{font-size:32px!important}.cta a{display:block!important;text-align:center!important}}
</style>
</head>
<body style="margin:0;padding:0;background-color:#ececee;color:#18181b">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${escapeHtml(intro)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#ececee">
<tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;border-radius:18px;overflow:hidden;background-color:#ffffff">
<tr><td class="pad" bgcolor="#0f0f10" style="padding:18px 36px;background-color:#0f0f10">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td><img src="${logo}" alt="Team Italfit" width="52" height="53" style="display:block;border:0;color:#ffffff;${font};font-size:14px"></td>
<td align="right" style="${font};font-size:14px;font-weight:700;color:#ffffff">Programma guidato ${escapeHtml(w.program)}</td>
</tr></table>
</td></tr>
<tr><td bgcolor="#0f0f10" style="background-color:#0f0f10;line-height:0"><img src="${image}" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0"></td></tr>
<tr><td style="height:5px;line-height:5px;font-size:0;background-color:${red}" bgcolor="${red}">&nbsp;</td></tr>
<tr><td class="pad" style="padding:36px 36px 8px">
<h1 class="title" style="margin:0 0 14px;${font};font-size:38px;line-height:1.05;font-weight:800;letter-spacing:-1.4px;color:#0f0f10">${escapeHtml(title)}</h1>
<p style="margin:0 0 26px;${font};font-size:17px;line-height:1.55;color:#3f3f46">${escapeHtml(intro)}</p>
<table role="presentation" class="cta" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td><a href="${href}" style="display:inline-block;padding:16px 28px;border-radius:12px;background-color:${red};color:#ffffff;${font};font-size:16px;font-weight:700;text-decoration:none">${button}</a></td></tr></table>
</td></tr>
<tr><td class="pad" style="padding:28px 36px 6px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
${steps
  .map(
    ([t, d], i) =>
      `<tr><td width="44" valign="top" style="padding:0 0 18px"><table role="presentation" cellspacing="0" cellpadding="0" border="0"><tr><td width="30" height="30" align="center" valign="middle" bgcolor="#0f0f10" style="width:30px;height:30px;border-radius:15px;background-color:#0f0f10;color:#ffffff;${font};font-size:14px;font-weight:700">${i + 1}</td></tr></table></td><td valign="top" style="padding:3px 0 18px;${cell}"><strong style="color:#0f0f10">${escapeHtml(t)}</strong><br><span style="color:#52525b">${escapeHtml(d)}</span></td></tr>`,
  )
  .join("\n")}
</table>
</td></tr>
<tr><td class="pad" style="padding:6px 36px 30px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-radius:14px;background-color:#f4f4f5" bgcolor="#f4f4f5">
<tr><td style="padding:18px 20px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
${rows.map(([k, v]) => `<tr><td valign="top" style="padding:4px 14px 4px 0;${cell};color:#52525b">${escapeHtml(k)}</td><td align="right" valign="top" style="padding:4px 0;${cell};font-weight:700;color:#0f0f10">${escapeHtml(v)}</td></tr>`).join("\n")}
</table>
</td></tr></table>
<p style="margin:16px 0 0;${font};font-size:14px;line-height:1.6;color:#52525b">${escapeHtml(manage)}</p>
</td></tr>
<tr><td class="pad" style="padding:20px 36px 28px;border-top:1px solid #e4e4e7;${font};font-size:13px;line-height:1.6;color:#62626b">
${w.firstAccess ? `${escapeHtml(expiry)}<br><br>Se il pulsante non funziona, copia questo link nel browser:<br><span style="word-break:break-all;overflow-wrap:anywhere;font-size:12px">${href}</span><br><br>` : ""}Serve una mano? Scrivi a <a href="mailto:info@teamitalfit.com" style="color:#0f0f10">info@teamitalfit.com</a>.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`,
  };
}
