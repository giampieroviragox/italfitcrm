# Team Italfit Workspace

- Progetto: Next.js App Router, React, TypeScript strict, Tailwind CSS e shadcn/ui (Radix).
- Leggere la documentazione della versione installata in `node_modules/next/dist/docs/` prima di cambiare API o convenzioni Next.js.
- Consultare siti e documentazione via Computer Use quando necessario; non usare Firecrawl (preferenza esplicita dell’utente).
- Con `.env.local` configurato il progetto usa il database reale TEAM ITALFIT CRM. Nei test usare solo record tecnici identificabili e rimuoverli alla fine. Non usare fixture locali come dati di produzione.
- Il CRM usa sessioni SSR, ruoli in `crm_access`, RLS e API server con scritture a record singolo e versioni per record (vedi `docs/data-layer.md`): non reintrodurre letture o scritture dell'intero stato, e carica i dati pesanti di uno studente solo quando serve. L’adapter locale è solo un fallback senza env. Non collegare il vecchio repository dimostrativo alle pagine operative. Non fidarsi mai del ruolo dichiarato dal client o dai user metadata.
- Segreti soltanto in file ambiente ignorati: nessuna chiave server nei bundle client o nella documentazione. Resend invia soltanto quando l’admin sceglie esplicitamente l’invito email, con dominio verificato e mittente configurato; nessun invio massivo automatico.
- Nessuna registrazione pubblica: gli studenti saranno creati e invitati dall’admin.
- Il 1 novembre 2026 l’utente ha confermato Coaching online → piani, Allenamento in sede → lezioni, tier completo → entrambi. Le regole sono salvate esplicitamente nel tier e applicate sul server: non derivare permessi dai nomi. Limite mensile delle lezioni facoltativo, calcolato sul mese della lezione in Europe/Rome. Una riduzione dei servizi conserva lo storico e consente di annullare prenotazioni esistenti.
- Il 2 novembre 2026 l’utente ha richiesto tier multipli per studente: `tierIds` contiene i tier assegnati, `tierId` conserva il primo ID per compatibilità. I servizi effettivi uniscono le policy esplicite dei tier; gli studenti precedenti con solo `tierId` restano compatibili. Lo stato CRM resta soltanto nei payload storici: la UI mostra l’accesso alla piattaforma e non Attivo/In pausa/Da attivare. Le nuove proprietà usano ID leggibili univoci (Key); gli ID esistenti restano immutati, anche se si rinomina il campo.
- Il 26 novembre 2026 l’utente ha deciso: i piani vanno a cicli di 4 settimane (`startsOn` + 27 giorni, `month` = mese d’inizio per la contabilità; niente più un piano per mese). «Piani e percorsi» non esiste più come libreria: i piani personalizzati appartengono a un cliente (`studentId`) e si gestiscono da Coaching online → cliente; la sezione Programmi guidati (Hyrox, Old School, Hybrid, Home Edition, `guidedCategory`) ha una versione corrente per categoria, assegnata agli iscritti (`guidedPrograms`) a cicli di 4 settimane dalla loro data di iscrizione, senza valore né compensi in contabilità. Il connettore MCP salva le bozze con un destinatario obbligatorio (cliente o programma guidato).
- Il 26 novembre 2026, dopo i documenti di Giorgio, l’utente ha deciso che i programmi guidati vanno a blocchi in sequenza: ogni iscritto parte dal Blocco 1 (con i test) e a ogni ciclo riceve il blocco successivo (`blockNumber`); se non è pubblicato resta «in attesa». Livello BASE/AVANZATO per iscritto (`guidedPrograms[].level`, copiato in `assignment.level`): lo studente vede solo il suo (`exercise.levels`). Gli esercizi `test` scrivono i massimali e le percentuali diventano kg con `loadBasis` del blocco (es. 3RM × 1,07) e `lift`. Le sessioni `optional` non contano nell’avanzamento. I blocchi si caricano come bozze con «Importa blocco» (JSON nel formato del connettore) o dal connettore.
- Il 30 novembre 2026 l’utente ha deciso i tier: Coaching online, Programma guidato, Allenamento in sede (Milano e Monza sono le sedi delle lezioni, non tier). Il tier Programma guidato salva il servizio esplicito `guided`; nei servizi dello studente `coaching` = piani personalizzati, `guided` = programmi guidati, `plans` = qualsiasi piano (allenamenti, massimali, gare). La home admin mostra i promemoria dei prossimi 10 giorni (programmi da preparare, gare, abbonamenti in scadenza, compleanni) e Coaching online si apre su «Da fare».
- UI in italiano, date `Europe/Rome`, layout responsive e controlli accessibili.
- Usare pnpm e preservare il lockfile. Prima della consegna: `pnpm check` e `pnpm build`, più verifica UI delle interazioni cambiate.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
