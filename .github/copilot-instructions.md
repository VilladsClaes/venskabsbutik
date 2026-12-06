# Instruktioner til GitHub Copilot – Venskabsbutikken

Du overtager et projekt, som indtil nu er bygget sammen med Claude Code. Læs også
[`docs/overdragelse.md`](../docs/overdragelse.md) (beslutninger, status, åbne spørgsmål) og
[`README.md`](../README.md) (opsætning, drift, betaling, kalender, sikkerhed), før du ændrer noget større.

## Hvad projektet er
En humoristisk webshop, hvor Villads Claes "sælger" venskabstjenester (lussinger, digte, vækning …) og
oplevelser, med admin-panel, venne-arkiv, kalender med events og venskabsabonnement.
Live på **https://venskab.villadsclaes.dk** (Vercel + Turso).

## Teknik
- **Next.js 16.3** (App Router, server actions) + React 19 + TypeScript. Denne Next-version har brud i forhold til
  din træningsdata: slå op i `node_modules/next/dist/docs/` før du bruger et Next-API, og følg deprecation-advarsler.
- **Tailwind CSS 4**, ingen UI-biblioteker. **Drizzle ORM** på libSQL/SQLite (`src/db/schema.ts`, migrationer i `drizzle/`).
- Login: signeret JWT-cookie (`jose`) + valgfri TOTP, i `src/lib/auth.ts`.
- Tests: Node's indbyggede test runner via `tsx --test` (filer `*.test.ts` i `test/` og ved siden af koden i `src/lib/`).

## Faste regler
1. **Alt synligt for brugeren skrives på dansk**, i samme lune tone som resten af siden. Commit-beskeder skrives også på dansk.
2. **Beløb er heltal i øre** (540 = 5,40 kr.). Brug `src/lib/money.ts` (`formatKr`, `parseKr`). Prisen er også varenummeret (`priceCode`).
3. **Serveren genberegner altid priser** ved bestilling – stol aldrig på priser fra klienten.
4. **Skemaændringer:** ret `src/db/schema.ts`, kør `npm run db:generate`, commit den nye SQL-fil i `drizzle/`. Ret aldrig gamle migrationer.
5. **Seed overskriver aldrig** admins ændringer – `npm run db:seed` indsætter kun det, der mangler.
6. **Venne-arkivets følsomme felter** bruger kolonnetypen `encryptedText` (AES-256-GCM, `src/lib/field-crypto.ts`). Nye felter med personlige oplysninger skal også bruge den. Upload aldrig privat materiale til Vercel Blob – det er offentligt.
7. **Kalenderen viser kun ledig/optaget**, aldrig titler eller detaljer fra Villads' egne aftaler.
8. Rør ikke `.env*`-filer og commit aldrig hemmeligheder. Nye miljøvariabler dokumenteres i `.env.example` og README.
9. Funktioner skal virke uden valgfri nøgler (SMTP, Stripe, Blob, kalender): mangler de, springes funktionen stille over.

## Før du afleverer
```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Arbejdsgang (ejerens regel)
Lokalt og GitHub skal være i sync. Arbejd på en gren, åbn en pull request, flet `main` ind, kør testene, og flet
med `gh pr merge <n> --merge` (aldrig force-push). Spørg ejeren ved konflikter, der ikke er rent mekaniske, eller
når tests fejler. Efter fletning ligger hovedmappen på `main` i samme version som `origin/main`.
Opdatér `docs/overdragelse.md`, når du træffer en ny beslutning eller afslutter et trin.
