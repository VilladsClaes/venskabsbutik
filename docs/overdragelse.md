# Overdragelse: Venskabsbutikken

Skrevet 6. december 2026 af Claude Code til GitHub Copilot (og andre kodeassistenter), som skal arbejde videre
uden at kende de tidligere samtaler. De korte, altid gældende regler står i
[`.github/copilot-instructions.md`](../.github/copilot-instructions.md). Opsætning og drift står i [`README.md`](../README.md).

## 1. Formål
Villads Claes havde en spøgefuld "venskabsbutik" på Google Sites. Den er flyttet til sit eget domæne,
**venskab.villadsclaes.dk**, som en rigtig webshop: man kan bestille venskabstjenester (37 tjenester fra den gamle
side), betale, få leveringer dokumenteret og tilmelde sig fælles oplevelser. Det er et hobbyprojekt med humor –
men det håndterer rigtige penge og personlige oplysninger om rigtige mennesker, så det skal være solidt.

## 2. Beslutninger og hvorfor

| Beslutning | Hvorfor |
|---|---|
| Next.js (App Router, server actions) i én kodebase til butik, admin og API | Én ting at vedligeholde og udgive |
| Vercel til hosting, Turso (libSQL) til database; lokalt en SQLite-fil `data/venskab.db` | Gratis på hobbyniveau, samme kode lokalt og i drift |
| Drizzle ORM med SQL-migrationer i `drizzle/` (0000–0013) | Typesikkert skema, migrationer kan køres mod Turso |
| Tailwind 4 og egne CSS-animationer (sol, skyer, regnbue, konfetti), ingen UI-bibliotek | Let og med egen personlighed |
| Beløb i øre som heltal; prisen fungerer også som varenummer (5,4 = lussing) | Ingen afrundingsfejl; bevarer en joke fra den gamle side |
| Serveren genberegner priser; ordrer gemmer et øjebliksbillede af pris og svar | Klienten kan ikke snyde, og gamle ordrer ændres ikke af nye priser |
| Produktspørgsmål i databasen i stedet for Google Forms | Alt samlet ét sted |
| Seed indsætter kun manglende data | Admins rettelser i drift må aldrig overskrives |
| Flere betalingsmåder: MobilePay, Stripe (automatisk via webhook), PayPal.Me, bank, krypto, "betal med venskab" | Kun Stripe kan bekræftes automatisk; resten registreres manuelt i admin |
| Mails via Villads' postkasse hos Simply.com (SMTP) | Domænet ligger allerede hos Simply |
| Billedupload til Vercel Blob (lokalt `public/uploads`) | Simpelt – men **offentligt**, derfor aldrig privat materiale |
| Kortfliser fra OpenStreetMap (ikke CARTO) | Licens/stabilitet |
| Admin: én adgangskode + valgfri TOTP-2FA, lås efter 5 forsøg pr. IP / 25 i alt (tabel `login_attempts`), session 12 timer | Venne-arkivet rummer følsomme data |
| "Husk denne computer": signeret cookie i et år; "Glem alle computere" tæller en generation op i `settings` | Ejeren ville ikke logge ind hele tiden; med 2FA gælder kun computere godkendt med 2FA |
| Venne-arkivets tekstfelter krypteres med AES-256-GCM (`encryptedText`, `ARCHIVE_ENCRYPTION_KEY`); produktion nægter at gemme uden nøgle | Turso skal kun se `enc:v1:…`. Mistes nøglen, er teksterne væk |
| Interaktions-arkivets samtaler (`archive_conversations.messages`, én række pr. person og kilde) gemmes krypteret og vises på vennens side i admin og i indsigtslinket | Beskederne kan bruges til personlige breve og gaver; kun tekster op til 4.000 tegn gemmes, og filerne forlader først computeren, når brugeren trykker gem |
| Analyser og forslag på vennens side (overblik, årsbrev, gaveidéer, faste temaer, perioder, øjeblikke, opfølgning, dækning) samt søgning på tværs af samtaler | Forslagene beregnes først ved klik og gemmes kun, når brugeren vælger dem. Valgte citater ligger krypteret i `year_quotes` og vises på årssiden, i indsigtslinket og i JSON-eksporten |
| Kalender: Google via OAuth; privat Outlook via publiceret ICS-link + mødeindkaldelser pr. mail (Microsoft Graph kun for arbejdskonti) | Private Microsoft-konti kan ikke registrere apps |
| Offentlig kalender viser kun ledig/optaget | Villads' egne aftaler er private |
| Events: "tilmeld først, betal når vi er nok" med minimum og frist; automatisk gennemførelse/aflysning; Vercel Cron kl. 7 (`/api/cron/events`, `CRON_SECRET`) | Ingen skal betale for noget, der ikke bliver til noget |
| Venskabsabonnement: man vælger type (nær ven, gammel skolekammerat, fest-ven, familie) og hvor længe man har kendt Villads; prisen falder fra 79 kr. til −5 kr. over 10 trin, og hvert trin ned kræver et minde, som Villads godkender i Livets væv. Vennen har sin egen side (`/vores-venskab/<token>`) med køb, fælles minder og formularen til at skrive mindet | Satire over abonnementer; betaling sker som fast overførsel uden for siden. Minder fra vennen ligger i `interactions` med `source='venskab'` og `approved=0`, indtil de godkendes |
| Dansk overalt i brugerfladen og i commits | Siden og ejeren er danske |
| Arbejdsgang: gren → pull request → fletning af sig selv; lokalt = GitHub | Ejerens regel for alle repositories |

## 3. Nuværende status (main @ `48fbee1`)
Færdigt og i drift:
- Butik (forside, tjenester, kurv, ordre, gave-tilstand, ønskeliste, certifikat), anmeldelser med godkendelse.
- Admin: overblik, ordrer med forarbejde (tjekliste, udkast, billeder), produkter, kunder/venne-arkiv med
  livstidslinje og indsigtslink (`/vores-venskab/<token>`), "Årets gang", leverancer, kalender, abonnementer, indstillinger.
- Oplevelser (`/oplevelser`): bænkekort, himmelglobus, tankemåler, lussing-hitliste, fødselsdage, rutekort, væggen,
  godhedstermometer, gækkebrev-værksted, godnathistorier, navneværksted, samtalebrev.
- Kalender og events med tilmelding, Google/Outlook-synk og ICS-feed.
- Stripe-webhook håndterer også forsinkede betalinger, der fejler (PR #2), med test i `test/stripe-webhook.test.ts`.

Under arbejde (ikke flettet):
- Grenen **`villadsclaes-venskabsbutik-import-flow`** (lavet med Copilot, nu skubbet til GitHub): import af venner
  fra kontakter/CSV med gennemsyn før gem (`/admin/kunder/import`, `src/lib/contact-import.ts`, `src/lib/contact-csv.ts`).
  Der er ingen pull request endnu. Næste skridt: flet `main` ind, kør tjek, åbn PR. Tjek at importerede personfelter,
  der hører til arkivet, gemmes krypteret.

## 4. Filstruktur (kort)
```
src/app/(shop)/      offentlige sider        src/app/admin/(panel)/  admin
src/app/actions.ts   bestilling, anmeldelser src/app/admin/*actions  admin-handlinger
src/app/event-actions.ts  tilmelding         src/app/api/            Stripe-webhook, cron, kalender-OAuth
src/components/      UI-komponenter          src/lib/                forretningslogik (betaling, events, krypto, mail …)
src/db/              skema, seed, scripts    drizzle/                SQL-migrationer
test/                tests                   public/routes/          GeoJSON til rutekortet
```

## 5. Kendte fejl og faldgruber
- `npm run lint` fejlede med hundredvis af fejl, fordi ESLint også læste agenternes arbejdskopier i `.claude/worktrees/`.
  Rettet ved at ignorere `.claude/**` i `eslint.config.mjs`.
- Der er kun én testfil til selve `main`. Det meste af logikken (events, abonnement, betaling, kryptering) er ikke dækket af tests.
- Next.js 16 adskiller sig fra ældre versioner; `next dev` genskriver en blok i `AGENTS.md` – det er forventet.
- Lokalt uden `ARCHIVE_ENCRYPTION_KEY` gemmes arkivfelter i klartekst med en advarsel; i produktion nægtes det.
- Der findes gamle arbejdskopier under `.claude/worktrees/` og `../copilot-worktrees/`. Rør dem ikke uden at spørge ejeren.

## 6. Åbne spørgsmål (spørg ejeren)
- Skal kontakt-importen gemme noget direkte i venne-arkivet, eller kun oprette kunder?
- Er produktionstjeklisten i README ("Før en produktionsudgivelse") gennemført – særligt backup/gendannelse og 2FA?
- Hvornår skal eksempel-anmeldelserne erstattes af rigtige?

## 7. Næste konkrete trin
1. Gør kontakt-importen færdig på sin gren og flet den via PR (se afsnit 3).
2. Skriv tests for `src/lib/events.ts` (gennemfør/aflys ved frist), `src/lib/subscription.ts` (pristrappen),
   `src/lib/field-crypto.ts` (kryptér/dekryptér, klartekst-fallback) og `src/lib/money.ts`.
3. Gennemfør tjeklisten "Før en produktionsudgivelse" i README, herunder en lille kontrolleret testordre i produktion.
4. Tilføj billeder til de 17 tjenester uden billedmedier (listen står i README under "Næste skridt") – det gør ejeren i admin.
5. Hold denne fil opdateret: flyt færdige trin til "Nuværende status" og tilføj nye beslutninger i tabellen.
