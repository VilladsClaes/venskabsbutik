import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { fetchGoogleContacts, googleContactsConfigured, refreshContactsToken, type GoogleContactsResult } from "./google";
import { decrypt, encrypt } from "./crypto";

type Connection = typeof s.contactConnections.$inferSelect;

/** Cookie der beskytter Google-rundturen mod forfalskede tilbagekald */
export const CONTACTS_STATE_COOKIE = "vb_kontakter_state";

export const contactsConfigured = googleContactsConfigured;

export async function getContactConnection(provider: "google" = "google"): Promise<Connection | undefined> {
  return db.query.contactConnections.findFirst({ where: eq(s.contactConnections.provider, provider) });
}

export async function saveContactConnection(tokens: {
  accessToken: string;
  expiresIn: number;
  refreshToken?: string;
  email?: string;
}) {
  const existing = await getContactConnection();
  const refresh = tokens.refreshToken ?? (existing ? decrypt(existing.refreshToken) : undefined);
  if (!refresh) throw new Error("Google gav ingen varig adgang – fjern appens adgang i din konto og prøv igen");
  const values = {
    provider: "google" as const,
    accountEmail: tokens.email ?? existing?.accountEmail ?? "",
    refreshToken: encrypt(refresh),
    accessToken: encrypt(tokens.accessToken),
    accessTokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
    lastError: null,
  };
  await db
    .insert(s.contactConnections)
    .values(values)
    .onConflictDoUpdate({ target: s.contactConnections.provider, set: values });
}

export async function removeContactConnection() {
  await db.delete(s.contactConnections).where(eq(s.contactConnections.provider, "google"));
}

async function accessToken(conn: Connection): Promise<string> {
  if (conn.accessToken && conn.accessTokenExpiresAt && conn.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
    return decrypt(conn.accessToken);
  }
  try {
    const tokens = await refreshContactsToken(decrypt(conn.refreshToken));
    await db
      .update(s.contactConnections)
      .set({
        accessToken: encrypt(tokens.accessToken),
        accessTokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000),
        lastError: null,
      })
      .where(eq(s.contactConnections.id, conn.id));
    return tokens.accessToken;
  } catch (e) {
    const message = `Adgangen kunne ikke fornyes – tilslut Google igen (${String(e).slice(0, 160)})`;
    await db.update(s.contactConnections).set({ lastError: message }).where(eq(s.contactConnections.id, conn.id));
    throw new Error(message);
  }
}

/** Henter vennelisten fra den tilsluttede Google-konto */
export async function fetchContactsFromGoogle(): Promise<GoogleContactsResult> {
  const conn = await getContactConnection();
  if (!conn) throw new Error("Google Contacts er ikke tilsluttet endnu");
  return fetchGoogleContacts(await accessToken(conn));
}
