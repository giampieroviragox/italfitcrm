# Chat studente – coach

Progetto della chat tra uno studente e il team che lo segue, sulla branch
`feature/chat-coach`.

## Stato

- **Fase 1 completata il 30 novembre 2026**: migrazione, API e test.
  `20261130090000_italfit_chat` è applicata in produzione tramite la
  Management API e registrata in `supabase_migrations.schema_migrations`;
  Realtime è impostato su soli canali privati (`private_only = true`).
- Prova sul database reale in una transazione sempre annullata (nessun record
  rimasto): numeri progressivi, reinvio con lo stesso `client_id` senza
  doppioni, `client_id` di un altro autore rifiutato (`PT400`), letture
  `after`, non letti, «letto» mai all’indietro e limitato all’ultimo
  messaggio, limite di 20 messaggi al minuto (`PT429`), campanelli accodati in
  `realtime.messages` con il solo `{studentId, seq}`.
- **Fase 2 completata il 30 novembre 2026**: `ChatProvider` (un canale per
  account, badge, rilettura dopo la riconnessione), `useChatThread`,
  `ChatConversation`; area studente `/area-studente/chat` con icona e badge
  nell’intestazione; team `/admin/chat` con elenco, ricerca e badge nella
  barra laterale, pulsante «Chat» nella scheda studente.
- Verifica sul database reale con la sessione studente (messaggi `[TEST chat]`
  poi cancellati): invio dall’interfaccia, risposta del team visibile dopo
  ~0,4 s (campanello ~80 ms, il resto è la lettura dal dev server), «Letto»
  sotto il messaggio dello studente, lettura sincronizzata tra due schede.
  Con il WebSocket chiuso a forza l’avviso compare e la conversazione legge
  ogni 4 s: un messaggio è comparso dopo 2,6 s (caso peggiore ~4,3 s); tolto il
  blocco il canale torna in ~0,2 s.
- Vista del team verificata il 30 novembre 2026 con l’account proprietario e
  lo studente in due schede: coach → studente ~0,5 s e studente → coach
  ~0,5 s dall’invio (salvataggio compreso), «Letto da Giampiero» e «Letto»,
  badge nella barra laterale e nell’elenco azzerati all’apertura, elenco e
  chat affiancati su desktop, schermo intero su telefono, pulsante «Chat»
  nella scheda studente. Messaggi `[TEST chat]` cancellati alla fine.
- Interfaccia: un solo `ChatPanel` per studente e coach (intestazione con
  indietro, foto e nome; schermo intero su telefono, scheda a tutta altezza su
  desktop). Nei risultati della ricerca l’email distingue gli omonimi.
- **Foto in chat (30 novembre 2026)**: migrazione
  `20261130120000_italfit_chat_photos` applicata in produzione e registrata.
  Il browser riduce la foto a un JPEG (lato lungo 1600 px, massimo 2 MB,
  orientamento applicato, metadati e posizione eliminati). Il server controlla
  l’accesso prima di leggere il file e lo salva nell’archivio privato
  `chat-foto` in `<studente>/<autore>-<client_id>.jpg`: un nuovo tentativo
  sovrascrive lo stesso file. Le foto si leggono solo da
  `/api/chat/[studentId]/foto/[messageId]`, con gli stessi controlli della chat;
  il percorso non arriva al browser. Didascalia facoltativa; nelle liste
  «📷 Foto». Verificato con studente e coach: foto con didascalia, foto
  verticale senza didascalia (arrivata in ~1,3 s), apertura a schermo intero,
  chiusura con Esc o tocco fuori. File e messaggi di prova cancellati.
- **HEIC (30 novembre 2026)**: dove il browser non legge l’HEIC (Chrome e
  Firefox fuori dai dispositivi Apple) la foto è convertita nel browser con
  `heic-to` (libheif, licenza LGPL-3.0), caricato solo per quei file. Vale per
  chat, foto profilo e ricevute (che diventano JPEG, così lo staff le apre).
  Provato su Chromium con un HEIC dal nome `IMG_0001.HEIC` e tipo vuoto:
  anteprima pronta in meno di un secondo.
- **File senza messaggio**: se l’invio fallisce dopo il caricamento, il server
  verifica se il messaggio è stato salvato e altrimenti cancella il file. Gli
  studenti non si eliminano dall’app (si archiviano: chat e foto restano come
  storico).
- **Anteprima nell’elenco**: `20261130140000_italfit_chat_inbox_last` usa
  l’ultimo messaggio esistente invece del numero `last_seq`, così una
  conversazione non resta senza anteprima se l’ultimo messaggio viene tolto.
  Da applicare in produzione.

## Decisioni dell’utente (30 novembre 2026)

- **Una conversazione per studente**, condivisa con il team che lo segue: chi
  vede già lo studente nel CRM (coach di riferimento, coach dell’abbonamento o
  del piano, admin con «Tutti gli studenti», super admin). Ogni messaggio
  mostra chi l’ha scritto.
- **Solo badge in app** nella prima versione: non letti e aggiornamento in
  tempo reale mentre l’app è aperta. Niente push né email (le email partono
  solo su scelta esplicita dell’admin).
- **Solo testo**: fino a 4.000 caratteri, link cliccabili. Le foto sono state
  aggiunte il 30 novembre 2026 (vedi Stato).

## Obiettivi

- Sicura: nessuna lettura diretta delle tabelle dal browser, autorizzazione
  sempre calcolata sul server con le regole esistenti (`requireAccess`,
  `staffScope`, `seesStudent`).
- Affidabile: nessun messaggio perso o duplicato, ordine stabile, ripresa
  automatica dopo rete assente o app in background.
- Quasi in tempo reale: consegna tipica sotto il secondo, garantita sotto i 5
  secondi anche quando la connessione real-time non è disponibile.

## Numeri di partenza

83 schede, 3 account studente attivi, 2 membri del team. Realtime Supabase sul
piano Free: 200 connessioni simultanee, 100 eventi/s, payload fino a 256 KB.
Margine ampio anche con tutti gli studenti attivi.

## Architettura: «campanello» real-time, contenuti dal server

Il browser non legge mai i messaggi da Supabase. Riceve solo un **campanello**
(«c’è qualcosa di nuovo nella conversazione X, fino al numero N») e poi chiede
i messaggi alla nostra API, che rifà tutti i controlli di accesso.

```
Studente/Coach ──POST /api/chat/[studentId]──▶ Next.js (Vercel)
                                               │ requireAccess + seesStudent
                                               │ rpc crm_chat_post (service role)
                                               ▼
                                         Postgres: messaggio + seq
                                               │ realtime.send() nella stessa
                                               │ transazione, un topic per
                                               │ destinatario
                                               ▼
Browser destinatari ◀── WebSocket ── Supabase Realtime (canale privato
   │                                  "inbox:<auth.uid>", solo campanello)
   └──GET /api/chat/[studentId]?after=N──▶ Next.js ──▶ messaggi nuovi
```

Perché così:

- **Il WebSocket va dal browser a Supabase**, non a Vercel: le funzioni
  serverless non devono tenere connessioni aperte.
- **Canale per utente, non per conversazione**: la policy RLS su
  `realtime.messages` è una riga (`topic = 'inbox:' || auth.uid()`), senza
  replicare in SQL le regole coach-studente che oggi vivono in TypeScript.
  I destinatari li calcola il server con `staffScope`.
- **Il campanello non contiene testo**: anche una sottoscrizione rimasta aperta
  dopo una revoca non riceve contenuti; la lettura successiva viene rifiutata.
- **`postgres_changes` scartato**: richiederebbe SELECT sulle tabelle per gli
  autenticati, contro la regola «tutte le letture passano dal server»
  (`20261117180000_italfit_server_only_reads`).
- **Polling puro scartato come canale principale**: per stare sotto i 5 s
  servirebbe una chiamata ogni 3–4 s per ogni utente con l’app aperta; resta
  come rete di sicurezza.

## Modello dati (nuova migrazione)

`crm_chat_threads` — una riga per studente.

| Colonna         | Note                                               |
| --------------- | -------------------------------------------------- |
| student_id (PK) | FK `crm_students`, `on delete cascade`             |
| last_seq        | ultimo numero assegnato, cresce sotto lock di riga |
| last_message_at | per ordinare l’elenco conversazioni                |

`crm_chat_messages`

| Colonna        | Note                                                         |
| -------------- | ------------------------------------------------------------ |
| id (uuid PK)   |                                                              |
| student_id     | FK thread                                                    |
| seq            | numero nella conversazione, `unique (student_id, seq)`       |
| client_id      | uuid generato dal browser, `unique (student_id, client_id)`  |
| author_user_id | utente Auth ricavato dalla sessione, mai dal payload         |
| author_kind    | `student` / `staff`                                          |
| author_record  | ID scheda studente o membro, per nome e foto                 |
| body           | testo, `check (char_length(btrim(body)) between 1 and 4000)` |
| created_at     | `now()` del database                                         |

`crm_chat_reads` — `(student_id, user_id)` PK, `last_read_seq`, `updated_at`:
non letti per persona e spunta «letto» lato studente.

RLS attiva su tutte e tre, nessun GRANT ad `anon`/`authenticated`; RPC
eseguibili solo dal `service_role`, come il resto del CRM.

## Scrittura: `crm_chat_post`

Una transazione:

1. `insert … on conflict (student_id, client_id) do nothing`: un reinvio dopo
   un timeout restituisce il messaggio già salvato, senza duplicati. Qui il
   reinvio automatico è sicuro (a differenza delle patch CRM) proprio grazie a
   `client_id`.
2. `update crm_chat_threads set last_seq = last_seq + 1 … returning` sotto lock
   di riga: `seq` segue l’ordine di commit nella conversazione, quindi chi ha
   letto fino a N ha visto tutto fino a N (stessa garanzia di `data-layer.md`).
3. Limite di frequenza: oltre 20 messaggi al minuto per autore → `PT429`.
4. Aggiorna `last_read_seq` dell’autore.
5. `realtime.send({studentId, seq}, 'chat', 'inbox:<uid>', true)` per ogni
   destinatario passato dal server. È nella transazione: se il commit fallisce
   il campanello non parte, se riesce parte sempre.

Il route handler (`POST /api/chat/[studentId]`): `checkOrigin`,
`requireAccess`, poi

- studente: `studentId` deve essere `access.record_id`, accesso non
  disattivato né archiviato (già in `requireAccess`);
- team: `seesStudent(staffScope(...), studentId)`.

I destinatari sono l’account dello studente più gli account del team che
vedono quello studente. Il calcolo usa solo la scheda dello studente, le sue
assegnazioni e l’elenco membri: nessuna lettura dell’intero stato.

## Lettura

- `GET /api/chat/[studentId]?after=N` → messaggi con `seq > N` (massimo 100),
  stessi controlli della scrittura. Senza `after`: ultimi 50; `before=N` per
  lo storico.
- `GET /api/chat` → per lo studente la sua conversazione; per il team
  l’elenco delle conversazioni visibili con non letti e ultimo messaggio.
- `POST /api/chat/[studentId]/letto` con `seq`: aggiorna `last_read_seq`
  (mai all’indietro) e suona il campanello agli altri per la spunta.
- Risposte `Cache-Control: no-store`.

## Client

- Un solo hook `useChatInbox` montato nello shell dello studente e nel
  workspace del team: apre il canale privato `inbox:<uid>` con il client
  browser di `@supabase/ssr` (sessione dai cookie, `realtime.setAuth` al
  refresh del token).
- Al campanello: lettura `after=<ultimo seq visto>`; campanelli ravvicinati
  vengono uniti in una sola lettura.
- **Rete di sicurezza per i 5 secondi**: se il canale non è `SUBSCRIBED`
  (rete assente, WebSocket bloccato, Realtime giù) la conversazione aperta
  legge ogni 4 s; con il canale attivo una lettura ogni 60 s. Sempre una
  lettura al ritorno in primo piano (`visibilitychange`), a `online` e a ogni
  riconnessione del canale.
- Invio ottimistico: il messaggio appare subito «in invio» con il suo
  `client_id`; errore → «Non inviato · Riprova» con lo stesso `client_id`.
- Deduplica per `seq`/`client_id`, ordine sempre per `seq`.
- Testo reso come testo (niente HTML), link con `rel="noopener noreferrer"`.

## Interfaccia

- **Studente**: voce «Chat» nell’area studente con badge; conversazione a
  tutta pagina su mobile, nome e foto di chi scrive per i messaggi del team.
- **Team**: sezione «Chat» con l’elenco delle conversazioni visibili (non
  letti, ultimo messaggio, ordinate per attività) e accesso dalla scheda
  studente. Badge totale nella navigazione.
- Date e orari in Europe/Rome, etichette «Oggi»/«Ieri», `aria-live` per i
  nuovi messaggi, invio con Invio e a capo con Maiusc+Invio.

## Configurazione Supabase

- Realtime: attivare **solo canali privati** (`private_only = true`, oggi
  `null`): nessuno può aprire canali pubblici con la chiave pubblicabile.
- Policy su `realtime.messages` per `authenticated`: SELECT solo con
  `realtime.topic() = 'inbox:' || auth.uid()::text` ed extension `broadcast`;
  nessuna policy di INSERT (i client non trasmettono, solo il database).

## Casi limite

- **Partizioni di Realtime**: `realtime.messages` è partizionata per giorno e
  le partizioni le crea il servizio Realtime quando è attivo. Prima della
  prima connessione non ce n’erano e `realtime.send` scartava il campanello
  con un semplice avviso; la prima connessione ha risposto `MissingPartition`
  e ha creato le partizioni. Quando c’è almeno un client collegato il servizio
  le mantiene. Il client deve quindi ripetere l’accesso al canale dopo un
  `CHANNEL_ERROR` e intanto leggere ogni 4 s.

- **Revoca o archiviazione**: le API rifiutano subito; il canale può restare
  aperto fino alla scadenza del token ma riceve solo campanelli vuoti.
- **Cambio di coach**: dal messaggio successivo il nuovo coach riceve i
  campanelli e vede lo storico; il precedente non può più leggerlo.
- **Studente senza account**: si può scrivere, leggerà al primo accesso.
- **Eliminazione dello studente**: la conversazione segue la scheda
  (`on delete cascade`).
- **Ordine e buchi**: se arriva il campanello N+2 senza N+1 si legge comunque
  `after=N`, quindi nessun buco.

## Messaggi automatici del coaching online (14 dicembre 2026)

Richiesta di Giorgio nella chiamata del 30 novembre: una settimana prima del
cambio programma il coach scrive al cliente in chat, e chi sta chiudendo il
pacchetto riceve la domanda sul rinnovo.

- **Quando:** ogni giorno alle 8:00 UTC (`/cron/messaggi-coaching`, protetto da
  `CRON_SECRET` come `/cron/supabase`). Un cliente riceve il messaggio se il
  suo ciclo personale in corso finisce entro 7 giorni: dal settimo giorno prima
  del nuovo ciclo fino al giorno prima. Se un giorno il cron salta, il messaggio
  parte il giorno dopo.
- **Quale:** «Ciao {nome}, tra una settimana rinnoviamo il programma! C’è
  qualcosa in particolare che vuoi dirmi?» se il pacchetto include un altro
  piano, contando anche i programmi consegnati prima del CRM (`plansBefore`) o un
  nuovo abbonamento che copre il prossimo ciclo. Altrimenti «Ciao {nome}, tra
  una settimana si chiude il tuo pacchetto. Com’è andato questo percorso?
  Fammi sapere se vuoi continuare insieme!».
- **Nome:** la proprietà «Nome confidenziale» (`nome-confidenziale`, gruppo
  Informazioni studente), per esempio «Chicca»; se è vuota, il nome.
- **Chi scrive:** il coach dell’abbonamento. Lo studente, come per ogni
  messaggio del team, vede Giorgio Galbiati.
- **A chi:** solo agli studenti con un account attivo. Restano esclusi gli
  archiviati, chi ha l’accesso disattivato, i programmi guidati e chi non ha un
  abbonamento. Senza account del coach il messaggio non parte.
- **Mai due volte:** il `client_id` del messaggio è un UUID ricavato da
  tipo, studente e data del nuovo ciclo, e `crm_chat_post` non salva due volte
  lo stesso `client_id` dello stesso autore. Un errore (es. il limite di 20
  messaggi al minuto) lascia il messaggio al giorno successivo.
- **Avviso al team:** in Home il promemoria del pacchetto che finisce si chiama
  «Pacchetto in chiusura · chiedi se vuole rinnovare».

## Fasi

1. Migrazione (tabelle, RPC, policy Realtime) e API con test.
2. Hook client, UI studente e UI team.
3. Verifica: due browser (studente e coach) con latenza misurata, rete
   staccata e ripresa, reinvio idempotente, accesso negato fuori ambito,
   record tecnici rimossi alla fine.
4. Dopo: foto, notifiche push per la PWA, eventuale modifica/eliminazione
   dei messaggi.
