import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { isAdmin } from "@/lib/auth";
import { CONTACTS_STATE_COOKIE } from "@/lib/contacts";
import { googleContactsAuthUrl, googleContactsConfigured } from "@/lib/contacts/google";

// Sender Villads videre til Google for at give adgang til kontakterne
export async function GET() {
  if (!(await isAdmin())) return new Response("Kun for admin", { status: 401 });
  if (!googleContactsConfigured()) return new Response("Google Contacts er ikke sat op – mangler GOOGLE_CLIENT_ID og GOOGLE_CLIENT_SECRET", { status: 400 });

  const state = randomBytes(18).toString("base64url");
  (await cookies()).set(CONTACTS_STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/kontakter",
    maxAge: 600,
  });
  return Response.redirect(googleContactsAuthUrl(state));
}
