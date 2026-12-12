import { decodeJwt } from "jose";
import { MAX_CONTACTS, normalizeContact, type ImportContact } from "../contact-import";
import { SITE_URL } from "../site";

// Google har ingen "venneliste" i Gmail. Vi bruger Google Contacts (People API) og
// de kontakter Google selv har gemt fra din mailkorrespondance.

const CONTACTS_SCOPE = "https://www.googleapis.com/auth/contacts.readonly";
const OTHER_CONTACTS_SCOPE = "https://www.googleapis.com/auth/contacts.other.readonly";
const API = "https://people.googleapis.com/v1";

export const googleContactsRedirectUri = () => `${SITE_URL}/api/kontakter/google/callback`;

export function googleContactsConfigured() {
  return !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
}

export type ContactsTokenSet = { accessToken: string; expiresIn: number; refreshToken?: string; email?: string };

type OAuthTokenResponse = { access_token: string; expires_in: number; refresh_token?: string; id_token?: string };

const toTokenSet = (t: OAuthTokenResponse): ContactsTokenSet => {
  let email: string | undefined;
  if (t.id_token) email = (decodeJwt(t.id_token) as { email?: string }).email;
  return { accessToken: t.access_token, expiresIn: t.expires_in, refreshToken: t.refresh_token, email };
};

const form = (body: Record<string, string>) => ({
  body: new URLSearchParams(body).toString(),
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
});

async function tokenCall(params: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", cache: "no-store", ...form(params) });
  if (!res.ok) throw new Error(`Google afviste adgangen (${res.status})`);
  return toTokenSet((await res.json()) as OAuthTokenResponse);
}

export function googleContactsAuthUrl(state: string) {
  return (
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: googleContactsRedirectUri(),
      response_type: "code",
      scope: ["openid", "email", CONTACTS_SCOPE, OTHER_CONTACTS_SCOPE].join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    })
  );
}

export function exchangeContactsCode(code: string) {
  return tokenCall({
    code,
    client_id: process.env.GOOGLE_CLIENT_ID!,
    client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    redirect_uri: googleContactsRedirectUri(),
    grant_type: "authorization_code",
  });
}

export function refreshContactsToken(refreshToken: string) {
  return tokenCall({
    refresh_token: refreshToken,
    client_id: process.env.GOOGLE_CLIENT_ID!,
    client_secret: process.env.GOOGLE_CLIENT_SECRET!,
    grant_type: "refresh_token",
  });
}

type Person = {
  names?: { displayName?: string; givenName?: string; familyName?: string }[];
  emailAddresses?: { value?: string }[];
  phoneNumbers?: { value?: string }[];
};

type Page<T> = T & { nextPageToken?: string };

async function getPage<T>(url: string, token: string): Promise<Page<T>> {
  const res = await fetch(url, { cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Google svarede ${res.status}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as Page<T>;
}

function toContact(person: Person): ImportContact | null {
  const name = person.names?.[0];
  const full = name?.displayName || [name?.givenName, name?.familyName].filter(Boolean).join(" ");
  if (!full) return null;
  const contact = normalizeContact({
    name: full,
    email: (person.emailAddresses?.[0]?.value ?? "").trim().toLowerCase(),
    phone: (person.phoneNumbers?.[0]?.value ?? "").trim(),
  });
  if (/[<>]/.test(contact.name)) return null;
  return contact;
}

export type GoogleContactsResult = { contacts: ImportContact[]; total: number; truncated: boolean };

/** Henter gemte kontakter og "andre kontakter" (folk fra mailkorrespondance) og fletter dem. */
export async function fetchGoogleContacts(accessToken: string): Promise<GoogleContactsResult> {
  const saved: Person[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 5; page++) {
    const url: string =
      `${API}/people/me/connections?` +
      new URLSearchParams({
        personFields: "names,emailAddresses,phoneNumbers",
        sources: "READ_SOURCE_TYPE_CONTACT",
        pageSize: "1000",
        ...(pageToken ? { pageToken } : {}),
      });
    const res: Page<{ connections?: Person[] }> = await getPage<{ connections?: Person[] }>(url, accessToken);
    saved.push(...(res.connections ?? []));
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }

  const other: Person[] = [];
  pageToken = undefined;
  for (let page = 0; page < 5; page++) {
    const url: string =
      `${API}/otherContacts?` +
      new URLSearchParams({
        readMask: "names,emailAddresses,phoneNumbers",
        pageSize: "1000",
        ...(pageToken ? { pageToken } : {}),
      });
    try {
      const res: Page<{ otherContacts?: Person[] }> = await getPage<{ otherContacts?: Person[] }>(url, accessToken);
      other.push(...(res.otherContacts ?? []));
      pageToken = res.nextPageToken;
      if (!pageToken) break;
    } catch {
      // "Andre kontakter" er en ekstra kilde – virker den ikke, bruger vi kun de gemte kontakter
      break;
    }
  }

  const seen = new Set<string>();
  const contacts: ImportContact[] = [];
  let total = 0;
  for (const person of [...saved, ...other]) {
    const contact = toContact(person);
    if (!contact) continue;
    const key = contact.email || contact.phone.replace(/\D/g, "") || contact.name.toLocaleLowerCase("da-DK");
    if (seen.has(key)) continue;
    seen.add(key);
    total++;
    if (contacts.length < MAX_CONTACTS) contacts.push(contact);
  }
  return { contacts, total, truncated: total > contacts.length };
}
