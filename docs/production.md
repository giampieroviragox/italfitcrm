# Rilascio Italfit

## Servizi

- Repository privata: `giampieroviragox/italfitcrm`, ramo `main`.
- Progetto Vercel: `italfitcrm`, ID `prj_4ykOLLyGiHjnmYmWTSB7Aqo4Ucdx`.
- Spazio Vercel: `giampieroviragoxs-projects`, autorizzato dall’utente.
- Indirizzo assegnato: `https://italfitcrm.vercel.app`.
- Database dedicato: TEAM ITALFIT CRM, ref `nvvaxfhpcsizchzaykoi`.
- Node.js 24, pnpm 11.25.0, installazione con lockfile e build `pnpm check && pnpm build`.

Le chiavi private sono variabili server sensibili nell’ambiente di produzione. Nessuna chiave viene conservata in questo documento. I deployment privi della configurazione Supabase falliscono esplicitamente: il fallback dimostrativo non viene pubblicato al posto del gestionale reale.

## Accessi e tier

Configurazione confermata dall’utente il 1 novembre 2026:

- Coaching online: piani abilitati, lezioni disabilitate.
- Allenamento in sede: lezioni abilitate, piani disabilitati, nessun limite mensile iniziale.
- Un nuovo tier può abilitare entrambi o nessun servizio; l’admin sceglie esplicitamente le abilitazioni.

Le regole sono nel campo `entitlements` del tier, salvato nel payload Postgres. Non si inferiscono permessi dal nome. I tier precedenti senza configurazione mantengono la compatibilità; quelli iniziali sono stati configurati esplicitamente.

Il limite delle lezioni è facoltativo e segue il mese della lezione in Europe/Rome. Prenotazioni e lezioni annullate non consumano disponibilità. Il controllo usa la stessa transazione versionata delle prenotazioni, anche in concorrenza. Ridurre i servizi o il limite non elimina lo storico; lo studente può annullare posti già prenotati.

## Lavori automatici

`vercel.json` pianifica i controlli giornalieri e `/cron/iscrizioni`, una voce per ogni ora della domenica (7–19 UTC): il piano Vercel può limitare ogni voce a un’esecuzione al giorno, in un minuto qualsiasi dell’ora. Le email della domenica dipendono dalla quota giornaliera di Resend: con un piano gratuito controllarla prima di attivare l’apertura settimanale.

## Ruoli e permessi del team

Il proprietario è il super admin: vede tutto ed è l’unico che gestisce team, ruoli, permessi e compensi (Impostazioni → Team). Gli altri membri hanno un ruolo, **Admin** o **Coach**, che fissa i permessi predefiniti; il super admin può personalizzarli persona per persona. Ruolo, permessi e percentuale di compenso sono salvati nella scheda del membro e modificabili solo dal proprietario.

- Admin: vede e gestisce tutto, compresi pagamenti e contabilità; solo il super admin gestisce il team.
- Coach: solo i propri studenti (coach di riferimento, dell’abbonamento o di un singolo programma) e la libreria piani; vede solo il proprio compenso.
- Marta Cardinali è coach: vede solo i clienti assegnati a lei (chat compresa) e «I miei compensi»; i clienti vedono sempre Giorgio Galbiati.
- **Compensi:** il coach riceve una cifra fissa per ogni programma personalizzato che segue, secondo la durata del pacchetto. Le cifre stanno nella scheda del membro (`compensationFees`) e contano nel mese in cui inizia il programma; i cicli oltre quelli inclusi e i programmi guidati non danno compenso.
- **Coach del programma:** si sceglie programma per programma, anche prima che sia preparato, da Coaching online → cliente → «Programmi del pacchetto» (`programCoaches` sull’abbonamento, poi `assignment.coachId`). Il coach dell’abbonamento è solo il predefinito. Lo cambia chi ha il permesso «Abbonamenti Coaching online»: un coach non può assegnarsi programmi da solo.
- Annalisa è la contabile, con permessi personalizzati: tutti gli studenti (solo anagrafica e abbonamenti), contabilità online (Coaching online, programmi guidati e merchandising, con i dati per le fatture) con approvazione delle ricevute, agenda. Non vede lezioni, compensi, né i «Dati riservati e chat» (`students.private`: chat, questionario, foto, misure, allenamenti, note, cronologia).

I permessi sono applicati dal server: lo stato inviato al browser è filtrato per membro, le scritture rimettono i dati nascosti e rifiutano le modifiche fuori ruolo, e ogni rotta controlla il permesso necessario. La migrazione `20261117180000_italfit_server_only_reads` rimuove la lettura diretta delle tabelle CRM da parte degli utenti autenticati: tutte le letture passano dal server. Applicata in produzione il 17 novembre 2026 tramite la Management API di Supabase e registrata in `supabase_migrations.schema_migrations`. La migrazione `20261118090000_italfit_tighten_self_grants` lascia agli utenti autenticati la sola lettura della propria riga in `crm_access` e `crm_preferences`; applicata il 18 novembre 2026.

## Inviti e recupero password con Resend

L’admin può inviare un invito o un reinvito via email oppure copiare e condividere il link personale. Il destinatario apre `/invito`, trova l’email già compilata e non modificabile e inserisce e conferma la password. Al salvataggio il server verifica il token e i permessi CRM, salva la password e apre l’area corretta. Email, tipo di invito e token sono protetti da una firma server. I link precedenti restano compatibili con il passaggio di conferma. L’anteprima GET può aprire il link e il token viene verificato al momento della conferma.

Per il recupero autonomo, lo studente apre **Password dimenticata?** e richiede un link. Supabase Auth invia l’email tramite SMTP Resend. Il template apre `/invito` con `TokenHash` e tipo `recovery`. La conferma esplicita invia il token a `/auth/confirm` e apre `/imposta-password`. Il link è utilizzabile una volta.

Il dominio verificato è `teamitalfit.com` e il mittente pubblico è `inviti@teamitalfit.com`. Gli inviti richiedono `RESEND_API_KEY`, `RESEND_FROM_EMAIL` e l’URL pubblico HTTPS su Vercel. Per il recupero, Supabase usa `smtp.resend.com` sulla porta `465`, con utente `resend` e una chiave Resend come credenziale SMTP. Vercel abilita la pagina pubblica tramite `AUTH_EMAIL_ENABLED=true`.

Per pubblicare il template brandizzato di recupero, apri **Authentication → Email Templates → Reset password** in Supabase. Usa come oggetto **Reimposta la password di Team Italfit** e incolla [recovery.html](../supabase/templates/recovery.html) come corpo. Mantieni il passaggio intermedio su `/invito`: il recupero deve continuare solo dopo la conferma esplicita del destinatario. Inviti e reinviti usano i template inclusi nell’app e si aggiornano con il deploy del codice.

Il servizio segnala conferma o mancata conferma dell’invio; in caso di errore conserva l’alternativa del link manuale. Non effettua reinvii automatici.

## Abbonamenti ai programmi guidati (Stripe)

Decisione del 19 dicembre 2026: 47 € ogni 4 settimane, un blocco a ogni pagamento.

- **Pagine pubbliche:** `/abbonamento/hyrox`, `/abbonamento/hybrid`, `/abbonamento/old-school`, `/abbonamento/home-edition`. Sono i link da mettere sul sito. Un programma è in vendita solo se il Blocco 1 è pubblicato e la chiave Stripe è configurata; altrimenti la pagina dice che non è ancora disponibile.
- **Cosa fa:** al primo pagamento crea o aggiorna la scheda (per email), con tier, iscrizione, Blocco 1, incasso, dati di fatturazione (codice fiscale e indirizzo chiesti da Stripe) ed email di benvenuto (`welcome-email.ts`), con il link per la password a chi non è mai entrato. A ogni rinnovo pagato assegna il blocco successivo. Pagamento fallito: il programma si chiude finché non riesce. Disdetta: aperto fino alla fine delle settimane pagate.
- **Rinnovi spostati:** se un blocco parte in ritardo (pagamento tardivo o pubblicazione in ritardo) il rinnovo si sposta, così le settimane sono sempre quattro. Se il prossimo blocco non è pubblicato il rinnovo slitta di un giorno alla volta. Per Stripe un rinnovo spostato risulta «in prova».
- **Webhook:** `/api/stripe/webhook`, firmato con `STRIPE_WEBHOOK_SECRET`. Gli avvisi dicono solo che qualcosa è cambiato: il CRM rilegge l’abbonamento da Stripe, quindi ordine e ripetizioni non contano. Ogni mattina `/cron/abbonamenti` ricontrolla tutti gli abbonamenti vivi.
- **Area studente:** stato, cambio carta, disdetta, pagamento arretrato e ricevute, sulle pagine di Stripe. Rimborsi e disdette del team si fanno su Stripe e arrivano da soli nel CRM.

**Prova online:** con una chiave della sandbox (`sk_test_`) su Vercel l’acquisto è aperto solo a chi è entrato come team (`salesOnTrial`); tutti gli altri vedono «non ancora disponibile». I clienti di prova finiscono nel CRM vero, incassi compresi: vanno rimossi prima di passare alla chiave vera, altrimenti il controllo del mattino non trova i loro abbonamenti.

Messa in linea, una volta sola:

1. `STRIPE_SECRET_KEY` (account vero) e `STRIPE_WEBHOOK_SECRET` su Vercel, solo Production. Facoltativo `GUIDED_TERMS_URL`, la pagina con le condizioni di vendita.
2. Prodotti, portale e webhook: `node --env-file=<file ignorato con la chiave vera> tools/stripe/setup.mjs --live --site https://<dominio> --webhook https://<dominio>/api/stripe/webhook`. Lo script non cambia ciò che esiste già.
3. Su Stripe, Impostazioni → Fatturazione → Abbonamenti ed email: nuovi tentativi per una settimana e poi annullamento dell’abbonamento; email al cliente per pagamenti non riusciti e carte in scadenza. Queste impostazioni non si possono fare dallo script.
4. Pubblicare almeno i Blocchi 1 e 2 di ogni programma in vendita.

In locale si usa soltanto la sandbox (`sk_test_`). Attenzione: il database resta quello vero, quindi i clienti di prova vanno rimossi.

## Ordini dal sito (WooCommerce)

Decisione del 14 dicembre 2026: niente registrazione pubblica. Un ordine pagato sul sito crea il cliente nel CRM; l’invito automatico è sospeso e il team lo manda dalla scheda.

- **Webhook:** su WordPress, WooCommerce → Impostazioni → Avanzate → Webhook → Aggiungi. Stato «Attivo», argomento «Ordine aggiornato» (`order.updated`), URL di consegna `https://<dominio del gestionale>/api/negozio/ordini`, versione API WP REST v3, un segreto lungo e casuale. Lo stesso segreto va su Vercel come `WOOCOMMERCE_WEBHOOK_SECRET`; senza, ogni chiamata è rifiutata.
- **Prodotti:** riconosciuti dall’ID WooCommerce, in `src/modules/crm/shop-orders.ts`. Percorsi Personalizzati 3443, 3445 e 3447 (3, 6 e 12 mesi); Programmi Guidati 3441 (Hyrox), 3439 (Hybrid), 3438 (Old School) e 3436 (Home Edition). Un prodotto nuovo vale solo se il nome contiene «Percorso personalizzato», «Coaching online» o «Programma guidato». Tutto il resto è merchandising.
- **Merchandising:** dal 19 dicembre 2026 entra nel CRM ogni ordine pagato. Chi compra merchandising ha il tier «Merchandising» (ID `merchandising`, senza servizi: niente area studente e niente invito se ha solo questo). Gli articoli e la spedizione stanno in `shopPurchases` (`merchandise: true`): in Contabilità → Online hanno un elenco e un CSV a parte e non contano negli incassi del coaching né nel Riepilogo.
- **Cosa fa:** considera solo gli ordini pagati («In lavorazione» o «Completato» con data di pagamento). Cerca il cliente per email oppure crea la scheda con nome, email, telefono e coach Giorgio Galbiati. Assegna il tier di ciò che è stato comprato (Coaching online, Programma guidato, Merchandising o più di uno; il tier guidato si trova dal servizio `guided`, non dal nome). Registra ogni pacchetto riconosciuto dal lunedì successivo al pagamento, o dopo il pacchetto in corso, con l’incasso dell’ordine (IVA compresa) alla data di pagamento. Un programma guidato iscrive il cliente alla categoria dal giorno del pagamento, dal Blocco 1 e a livello Base (il team lo cambia dalla pagina del programma); chi è già iscritto resta com’è e si aggiunge solo il pagamento. Gli incassi dei programmi guidati stanno negli acquisti dal sito (`shopPurchases`): si vedono nella scheda, sotto Coaching online, e in Contabilità tra gli incassi del mese. Lascia un commento nella scheda con il numero d’ordine e gli eventuali prodotti non riconosciuti.
- **Invito:** sospeso. Il commento sulla scheda ricorda di mandarlo con «Invita studente». Con `SHOP_AUTO_INVITE=true` su Vercel (e un redeploy) riparte in automatico: se il cliente non ha ancora un account, l’invito parte subito via email. Al primo accesso trova il questionario iniziale.
- **Mai due volte:** la scheda conserva il numero d’ordine e lo stesso ordine ricevuto più volte non aggiunge niente; un cliente già invitato non viene reinvitato.
- **Errori:** firma sbagliata → 401. Errori temporanei (database) → 503, così WooCommerce riprova. Ordini non pagati o non validi → 200 senza modifiche, perché WooCommerce disattiva i webhook che falliscono di continuo.
- **Dati di fatturazione:** dall’ordine il CRM salva anche intestatario, codice fiscale (campo `billing_codice_fiscale` del checkout, nei metadati dell’ordine `_billing_codice_fiscale`) e indirizzo, in `billingDetails` sulla scheda. Vale l’ordine più recente; se l’ordine viene corretto sul sito, il CRM si aggiorna. Li vede solo chi ha «Contabilità online» (Annalisa e gli admin), nella contabilità accanto agli incassi, nel CSV degli incassi e nella scheda. Le fatture si fanno fuori dal CRM. Coach, studenti e connettore non li ricevono; la cronologia registra solo che sono cambiati.

## Verifiche di questo passaggio

62 test automatici, lint, TypeScript e build locale. Sette prove sul database reale: salvataggio delle abilitazioni, scansioni del link non distruttive e conferma POST con controllo dell’origine, isolamento online/sede, limiti concorrenti, cancellazione dopo riduzione dei servizi, invio email disabilitato correttamente.

Stato e prove del deployment vengono riportati nel resoconto di rilascio dopo il controllo dell’indirizzo pubblico.

## Livello dati a record singoli

Dal 19 novembre 2026 il CRM scrive solo i record cambiati, con versioni per
record, e legge differenze: vedi `docs/data-layer.md`. La migrazione
`20261119090000_italfit_record_sync` è stata applicata in produzione tramite la
Management API e registrata in `supabase_migrations.schema_migrations`.

## Cicli di 4 settimane

La migrazione `20261126090000_italfit_plan_cycles` toglie il vincolo `unique(student_id, month)` da `crm_assignments`: due cicli possono iniziare nello stesso mese e i programmi guidati corrono in parallelo ai piani personalizzati. Le sovrapposizioni sullo stesso binario le rifiuta il server. Applicata in produzione il 26 novembre 2026 tramite la Management API e registrata in `supabase_migrations.schema_migrations`; il catalogo conferma che `crm_assignments_student_id_month_key` non esiste più e che c'è l'indice `crm_assignments_student`.

## App installabile (PWA)

- Il manifest (`src/app/manifest.ts`) e le icone (`public/icons/`) rendono il CRM installabile: su iPhone da Safari con Condividi → Aggiungi alla schermata Home, su Android da Chrome con Installa app. L'app si apre da `/login`, che porta ognuno alla propria area.
- Il service worker (`public/sw.js`) serve solo una pagina "Sei offline" (`public/offline.html`) quando una navigazione fallisce. Non salva pagine, API o dati di una persona: non c'è modalità offline del CRM.
- Le icone sono il logo bianco su `#0f0f10`: per cambiarle sostituire i PNG in `public/icons/` (192, 512, maskable 512 e Apple Touch 180).
- La pagina di accesso mostra su iPhone e iPad un suggerimento per aggiungere l'app alla Home, finché non è già installata.
