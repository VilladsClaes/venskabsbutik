import { cookies } from "next/headers";
import { isAdmin } from "@/lib/auth";
import { CONTACTS_STATE_COOKIE, saveContactConnection } from "@/lib/contacts";
import { exchangeContactsCode } from "@/lib/contacts/google";
import { safeEqual } from "@/lib/tokens";

const backTo = (req: Request) => (msg: string) =>
  Response.redirect(new URL(`/admin/kunder/import?besked=${encodeURIComponent(msg)}`, req.url));

// Google sender Villads tilbage hertil med en engangskode, som byttes til en varig nøgle
export async function GET(req: Request) {
  if (!(await isAdmin())) return new Response("Kun for admin", { status: 401 });
  const back = backTo(req);

  const url = new URL(req.url);
  const jar = await cookies();
  const expected = jar.get(CONTACTS_STATE_COOKIE)?.value ?? "";
  jar.delete({ name: CONTACTS_STATE_COOKIE, path: "/api/kontakter" });
  if (url.searchParams.get("error")) return back(`Afbrudt: ${url.searchParams.get("error_description") ?? url.searchParams.get("error")}`);
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  if (!code || !safeEqual(state, expected)) return back("Login udløb eller passede ikke – prøv igen");

  try {
    await saveContactConnection(await exchangeContactsCode(code));
  } catch (e) {
    console.error("Google Contacts-tilslutning fejlede", e);
    return back(`Kunne ikke tilslutte Google Contacts: ${String(e).slice(0, 160)}`);
  }
  return back("Google Contacts er tilsluttet ✅");
}
