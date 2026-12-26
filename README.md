# 🌞 Venskabsbutikken

Villads Claes' webshop med venskaber til salg – flyttet fra Google Sites til sit eget domæne, **venskab.villadsclaes.dk**.

## Teknik

| Del | Valg | Hvorfor |
|---|---|---|
| Framework | **Next.js 16** (React, TypeScript) | Én kodebase til butik, admin og server |
| Styling | **Tailwind CSS 4** + egne CSS-animationer | Sol, skyer, regnbuer og konfetti uden tunge biblioteker |
| Database | **SQLite/libSQL** via **Drizzle ORM** | Lokalt en simpel fil; i drift en gratis Turso-database med præcis samme kode |
| Login | Signeret cookie (JWT via `jose`) + valgfri TOTP-2FA | Én adgangskode til admin, låst efter for mange forsøg |

## Kom i gang lokalt

Du skal kun have **Node.js** (version 20 eller nyere) installeret – det har du allerede.

```bash
npm install
cp .env.example .env.local   # udfyld ADMIN_PASSWORD og SESSION_SECRET
npm run db:setup             # opretter databasen og fylder de 37 tjenester ind
npm run dev                  # åbn http://localhost:3000
```

Admin ligger på **http://localhost:3000/admin**.

### Import af venner

Under **Admin → Kunder → Importér venner** kan du vælge en CSV-eksport fra
[Google Contacts](https://support.google.com/contacts/answer/7199294?hl=da) eller
[Outlook](https://support.microsoft.com/en-us/outlook/people/import-or-export-contacts-in-outlook-using-a-csv-file).
Filen skal være UTF-8-kodet og have overskrifter; vælg manuelt kolonnerne for
navn (eventuelt fornavn og efternavn), e-mail og telefon. Filen læses kun i
browseren; kun valgte felter sendes til serveren ved gennemgang. Andre felter,
såsom noter, sendes ikke. Opdel større filer lokalt i højst 500 datalinjer med
overskrifter i hver fil. Slet eller opbevar eksportfilen sikkert bagefter.

Du kan også indsætte en lokalt klargjort tabulatorsepareret liste med én person
pr. linje: `navn`, `e-mail`, `telefon`.
Kun navnet er obligatorisk; lad de øvrige felter være tomme ved behov. Der kan
behandles højst 500 personer ad gangen. Gennemgå forhåndsvisningen, og vælg
udtrykkeligt de personer, der skal oprettes. Mulige dubletter på navn, e-mail
eller telefon blokeres og skal afklares manuelt; eksisterende poster ændres ikke.
Kontrollen gentages ved oprettelse.

#### Google Contacts og Facebook

Import-siden kan hente vennelisten direkte fra Google Contacts (People API,
`contacts.readonly` og `contacts.other.readonly`). Den bruger samme
`GOOGLE_CLIENT_ID` og `GOOGLE_CLIENT_SECRET` som kalenderen; slå **People API**
til i Google Cloud-projektet og tilføj omdirigerings-URI'en
`https://venskab.villadsclaes.dk/api/kontakter/google/callback` (og
`http://localhost:3000/api/kontakter/google/callback` lokalt). Nøglerne gemmes
krypteret i tabellen `contact_connections` og kan fjernes igen fra siden.
Facebook-eksporten `friends.json` kan uploades og læses i browseren.

#### Interaktions-arkiv

Under **Admin → Interaktioner** (`/admin/kunder/arkiv`) kan SMS-, mail- og
Facebook-arkiver uploades. Filerne læses i browseren. Antal beskeder pr. år,
første og seneste dato samt kontaktoplysninger gemmes i `interaction_stats` og
`archive_imports`. Beskedteksterne (højst 4.000 tegn pr. besked) gemmes
krypteret i `archive_conversations` og vises på hver vens side og i
indsigtslinket. Samme eksport kan uploades igen uden at tælle dobbelt; en nyere
eksport erstatter samtalen, hvis den har flere beskeder.

På hver vens side kan du hente et overblik, forslag til årsbrevet, gaveidéer,
faste temaer, perioder, øjeblikke, opfølgning og arkivdækning ud fra samtalerne.
Forslagene beregnes først, når du trykker, og gemmes kun, når du selv vælger
dem (fx som personlig hilsen eller valgt citat i `year_quotes`, der også vises i
indsigten og JSON-eksporten). Arkivsiden har søgning på tværs af alle samtaler,
dækningsoversigt og en intern huskeliste over venner uden ny ordre.

Opbevar runtime-nøgler og tokens uden for kildekoden, f.eks. i miljøvariabler
eller et sikkert secret store; læg aldrig eksportfiler med persondata i
repositoryet.

### Nyttige kommandoer

| Kommando | Gør |
|---|---|
| `npm run dev` | Starter udviklingsserveren |
| `npm run build` | Bygger til produktion (tjekker også typer) |
| `npm test` | Tester Stripe-webhookens betalingstilstande |
| `npm run lint` | Kontrollerer kodekvalitet |
| `npm run db:generate` | Laver en ny migration efter ændringer i `src/db/schema.ts` |
| `npm run db:migrate` | Kører migrationer mod databasen |
| `npm run db:seed` | Indsætter produkter der mangler (overskriver aldrig dine ændringer) |
| `npm run db:seed-arkiv` | Lægger opdigtede testpersoner i venne-arkivet (`-- --fjern` sletter dem igen) |
| `npm run db:krypter-arkiv` | Krypterer arkivfelter, der stadig er klartekst (`-- --kør` for at gøre det) |
| `npm run admin:totp` | Laver en ny 2FA-hemmelighed og viser QR-koden til din godkendelsesapp |
| `npm run db:studio` | Åbner Drizzle Studio – se og ret databasen i browseren |

## Struktur

```
src/
  app/(shop)/        Butikken: forside, tjenester, kurv, ordre, om-sider
  app/admin/         Baglokalet: overblik, ordrer, produkter, kunder, anmeldelser
  app/actions.ts     Bestilling og anmeldelser (serveren genberegner altid priser)
  components/        Sol, skyer, regnbue, produktkort, kurv, galleri …
  db/schema.ts       Databasens tabeller
  db/seed-data.ts    Alt indholdet fra den gamle side
public/images/       Billeder hentet fra den gamle Google Site
```

## Databasen

- **products** – tjenesterne (pris, tagline, beskrivelse, "godt til", med småt, farve, emoji, kategori)
- **product_variants** – udgaver med egen pris (fx "Dit ansigt på pude")
- **product_media** – billeder, YouTube-videoer og eksempler fra tidligere købere
- **product_questions** – spørgsmål kunden besvarer ved bestilling (erstatter Google Forms)
- **customers** – kunder (genkendes på e-mail/telefon), dæknavn og om de må nævnes
- **orders / order_items** – ordrer med status og et øjebliksbillede af pris og svar
- **payments** – registrerede indbetalinger (klar til flere betalingsmetoder senere)
- **testimonials** – anmeldelser; nye skal godkendes i admin
- **settings** – MobilePay-nummer, telefon, intro-video

Alle beløb gemmes i øre (540 = 5,40 kr.).

## Betaling

Kunden vælger betalingsmåde i kurven. Metoderne slås til og sættes op under **Admin → Indstillinger**.

| Metode | Hvordan | Bekræftelse |
|---|---|---|
| 💙 Vipps MobilePay | Overførsel med ordrenummer i beskeden | Manuel (“Registrér betaling”) |
| 💳 Stripe | Kort, Apple Pay, Google Pay og MobilePay på Stripes betalingsside | **Automatisk** via webhook `/api/stripe/webhook` |
| 🅿️ PayPal | PayPal.Me-link med beløbet udfyldt | Manuel |
| 🏦 Bankoverførsel | Reg.nr./konto + ordrenummer | Manuel |
| 🪙 Krypto | Tegnebog + QR, beløb omregnet med dagskurs (CoinGecko) | Manuel |
| 💛 Betal med venskab | Kunden tilbyder en tjeneste tilbage | Manuel – du godkender byttet |

Kunden kan skifte betalingsmåde på ordresiden, så længe ordren afventer betaling.
Den gamle idé om at **prisen er varenummeret** (5,4 = lussing) er bevaret og vises på produkterne.

## Sæt den i drift på venskab.villadsclaes.dk

Anbefalet (gratis til en hobbybutik): **Vercel** til hjemmesiden + **Turso** til databasen.

1. Læg koden på GitHub.
2. Opret en database på [turso.tech](https://turso.tech) og hent URL + token.
3. Kør migrationer og seed mod Turso:
   ```bash
   DATABASE_URL=libsql://... DATABASE_AUTH_TOKEN=... npm run db:setup
   ```
4. Importér projektet på [vercel.com](https://vercel.com) og sæt miljøvariablerne fra `.env.example`
   (`DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `ARCHIVE_ENCRYPTION_KEY`,
   `ADMIN_TOTP_SECRET`, `NEXT_PUBLIC_SITE_URL`). Se [Sikkerhed](#sikkerhed-admin-og-venne-arkiv).
5. Tilføj domænet `venskab.villadsclaes.dk` i Vercel og opret en CNAME-post for `venskab` hos Simply.com med den værdi, Vercel angiver.

`www.villadsclaes.dk` er reserveret til en fælles landingsside for Villads' sites.

## Oplevelser og påfund

| Hvad | Hvor |
|---|---|
| Leveringsdagbog (sted, foto, hvem) – driver kort, globus og tællere | `/admin/leverancer` |
| Bænkekortet, Himmelglobussen, Tankemåleren, Lussing-hitlisten, Fødselsdags-nedtællingen, Rutekortet, Væggen, Godhedstermometret, Gækkebrev-værkstedet, Godnathistorierne, Navneværkstedet, Samtalebrevet | `/oplevelser` |
| Gavetilstand med digitalt gavekort | kurven → “Det er en gave” → `/gave/<ordre>` |
| Venskabsniveauer og venskabscertifikat | ordresiden |
| Dagens venskab (gratis bonus), lykkehjul, live-ticker | forsiden |
| E-mails (Simply SMTP), billedupload (Vercel Blob), statistik (Vercel Analytics) | se status i `/admin/indstillinger` |

Ruterne på rutekortet ligger som GeoJSON i `public/routes/` (hentet fra de gamle Google My Maps).

## Kalenderen og events

`/kalender` viser en månedskalender med hvornår Villads er **ledig/optaget** (kun tidsrum – aldrig titler) og de
**events** man kan tilmelde sig: bow combat, lasertag, MTB-tur, saunatur, bytur, vandretur, shelternat …
Runde fødselsdage foreslås automatisk og linker til Fødselsdags-produktet.

| Hvad | Hvor |
|---|---|
| Aktiviteter (produkter man tilmelder sig datoer på – flueben “Aktivitet”) | `/admin/produkter`, vises under *Fælles oplevelser* |
| Opret/ret datoer (minimum, frist, praktisk info, pris, pladser, rute) | `/admin/kalender` – fra skabelon eller “Planlæg dato” |
| Interesserede pr. aktivitet | `/admin/kalender` |
| Eventside med deltagere og tilmelding | `/kalender/<slug>` |
| Deltagerens egen side (status, betaling, afmelding) | `/tilmelding/<nøgle>` – linket står i mailen |

**Flowet – tilmeld først, betal når vi er nok:**
1. Du opretter en dato med et **minimum** og en **tilmeldingsfrist** (standard 3 dage før kl. 12). Der kommer en
   **“måske”-post** i din kalender, og dem der har sagt de er interesserede i aktiviteten, får en mail.
2. Man tilmelder sig med navn og e-mail – evt. med venner (hver med egen e-mail). Ingen betaling. Eventsiden viser
   “4 af 6 tilmeldt” og fornavnene (man kan vælge sig skjult). Man kan melde fra via linket, så længe der samles.
3. Når minimum er nået, **gennemføres** eventet automatisk: hver tilmelding får en ordre (den der tilmeldte betaler for
   sine venner), alle får en “vi kører!”-mail med betalingslink, og kalenderposten bliver en rigtig aftale med alle
   deltagere. Nye tilmeldinger derefter bliver inviteret og bedt om at betale med det samme.
4. Ikke nok ved fristen → eventet **aflyses** automatisk, alle får besked, og posten fjernes.
5. Ubetalt efter 3 dage → én venlig påmindelse, og du får en liste. Du kan fjerne folk i admin (beløbet rettes).

Frister og påmindelser tjekkes hver morgen af Vercel Cron (`/api/cron/events`, kræver `CRON_SECRET`) og løbende,
når nogen kigger på events. Skabelonerne (`src/lib/event-templates.ts`) rummer idéer fra Villads' OneNote; dem med
`activity` bliver oprettet som aktiviteter af `npm run db:seed`.

### Tilslut Google Kalender
1. Gå til [console.cloud.google.com](https://console.cloud.google.com) → nyt projekt → *APIs & Services* → slå **Google Calendar API** til.
2. *OAuth consent screen*: vælg *External*, tilføj dig selv som testbruger (eller udgiv appen).
3. *Credentials* → *Create credentials* → *OAuth client ID* → *Web application*.
   Omdirigerings-URI: `https://venskab.villadsclaes.dk/api/kalender/google/callback` (og `http://localhost:3000/api/kalender/google/callback` lokalt).
4. Sæt `GOOGLE_CLIENT_ID` og `GOOGLE_CLIENT_SECRET` i Vercel og klik **Tilslut** under `/admin/kalender`.

### Tilslut Outlook (privat konto)
Private Microsoft-konti kan ikke registrere apps, så Outlook kobles på med et publiceret kalenderlink:
1. Outlook.com → *Indstillinger* → *Kalender* → *Delte kalendere* → *Udgiv en kalender*.
2. Vælg kalenderen og **“Kan se, hvornår jeg er optaget”**, klik *Udgiv*, og kopiér **ICS**-linket.
3. Indsæt det under `/admin/kalender`. Linket gemmes krypteret og bruges kun til ledig/optaget.
4. Skriv din Outlook-adresse under **Event-invitationer til din Outlook**. Så sender butikken (fra `SMTP_USER`) en
   foreløbig mødeindkaldelse, når der oprettes en dato, opdaterer den med alle deltagere som mødedeltagere, når eventet
   gennemføres, og aflyser den, hvis det ikke bliver til noget. Deltagerne får hver deres invitation (uden at se
   hinandens e-mails). Er feltet udfyldt, sendes deltagerinvitationer kun på denne måde – også hvis Google er tilsluttet.

For at se dine events i Outlook: *Tilføj kalender* → *Abonner fra internettet* → `https://venskab.villadsclaes.dk/kalender/feed.ics`.

Har du en arbejds-/skolekonto, kan du i stedet bruge fuld Outlook-synk: opret en app i
[entra.microsoft.com](https://entra.microsoft.com) med omdirigerings-URI `…/api/kalender/outlook/callback` og
Graph-rettighederne `Calendars.ReadWrite`, `User.Read`, `offline_access`, og sæt `MICROSOFT_CLIENT_ID` og
`MICROSOFT_CLIENT_SECRET`.

Er begge tilsluttet, læses ledig/optaget fra begge, og eventet lægges i begge – men deltagerne inviteres kun fra
**hovedkalenderen**, så de ikke får to invitationer. Adgangsnøglerne gemmes krypteret (AES-GCM ud fra `SESSION_SECRET`).

## Sikkerhed: admin og venne-arkiv

Venne-arkivet rummer personlige oplysninger om rigtige mennesker, så admin og databasen er hærdet:

- **Login** låses i 15 minutter efter 5 mislykkede forsøg fra samme IP-adresse (og efter 25 i alt fra alle).
  Forsøgene gemmes i tabellen `login_attempts` med en hash af IP-adressen, så det virker på tværs af Vercels
  serverless-instanser. En session varer 12 timer.
- **2FA** slås til ved at sætte `ADMIN_TOTP_SECRET`. Kør `npm run admin:totp`, scan QR-koden med din
  godkendelsesapp (1Password, Google Authenticator …), og læg hemmeligheden i `.env.local` og i Vercel. Login beder
  derefter om den 6-cifrede kode, og hver kode kan kun bruges én gang. Sessioner fra før 2FA blev slået til, holder op med at virke.
  Fjernes variablen igen, er 2FA slået fra.
- **Kryptering:** `customers.about_them`, `together`, `notes`, `how_we_met`, `interactions.title`, `body`,
  `archive_conversations.messages` og `year_notes.body` krypteres med AES-256-GCM, før de gemmes, og dekrypteres, når de læses (kolonnetypen
  `encryptedText` i `src/db/schema.ts`, helperne ligger i `src/lib/field-crypto.ts`). Turso ser kun `enc:v1:…`.
  Lav en nøgle med:
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
  ```
  Uden nøgle nægter produktion at gemme arkivfelter. Lokalt gemmes de i klartekst med en advarsel.

**Første gang i produktion** (eller når nøglen er sat lokalt): klartekst fra før krypteringen kan stadig læses,
men skal krypteres én gang:

```bash
DATABASE_URL=libsql://... DATABASE_AUTH_TOKEN=... ARCHIVE_ENCRYPTION_KEY=... npm run db:krypter-arkiv
DATABASE_URL=libsql://... DATABASE_AUTH_TOKEN=... ARCHIVE_ENCRYPTION_KEY=... npm run db:krypter-arkiv -- --kør --ja-produktion
```

Den første kommando viser kun, hvor mange felter der mangler. Scriptet kan køres igen uden skade.

> ⚠️ **Mister du `ARCHIVE_ENCRYPTION_KEY`, er arkivteksterne væk.** Gem nøglen i din password manager. Den kan ikke
> skiftes uden at dekryptere og kryptere alt igen.
>
> Billeder uploadet fra admin ligger **offentligt** i Vercel Blob. Upload aldrig dagbogssider, skærmbilleder af
> SMS'er eller andet råt kildemateriale. Skriv det ind som tekst i et øjeblik i stedet, så det bliver krypteret.

## Før en produktionsudgivelse

- Kør `npm test`, `npm run lint` og `npm run build`.
- Test en ordre med Stripes testnøgler: betal, kontrollér at webhooken registrerer betalingen, og prøv også en forsinket betaling, der fejler, hvis din Stripe-opsætning tilbyder den. Kunden skal kunne gå tilbage til ordresiden og prøve igen eller vælge en anden metode.
- Send en testordre med SMTP slået til, og kontrollér bestillingsmailen, mailen efter ordrestatus ændres og fejlmailen ved en forsinket Stripe-betaling.
- Kontrollér at Vercel Cron kører `/api/cron/events`, og at `CRON_SECRET` er sat.
- Tag en databasebackup og afprøv gendannelse i en separat database. Opbevar `ARCHIVE_ENCRYPTION_KEY` sikkert og separat fra databasen.
- Slå admin-2FA til. Husk, at filer uploadet til Vercel Blob er offentlige; upload kun materiale, der må deles.

## Næste skridt

- Tilføj billeder til de 17 tjenester, der endnu ikke har billedmedier. De kan uploades fra **Admin → Produkter**:
  Eskort-dreng, Dedikeret digt, Jeg tager skylden, Vanding af blomster, En tilpasset undskyldning,
  Skan og opsummér en bog, Madplan, Investér med Kiva, Jeg hepper på dig, Jeg lytter i 10 minutter,
  Jeg lærer hele dit navn, Jeg siger nej for dig, En sky opkaldt efter dig, Jeg vækker dig,
  Jeg spiser din mislykkede mad, Jeg tager med på ferie (som papfigur) og Venskabsabonnement.
- Erstat eksempel-anmeldelserne med rigtige anmeldelser, når de er indsendt og godkendt under **Admin → Anmeldelser**.
- Efterprøv ordreflowet i produktion med en lille, kontrolleret testordre, når testmiljøet er godkendt.
