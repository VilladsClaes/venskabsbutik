import { createHash } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { jwtVerify, SignJWT } from "jose";
import { cookies, headers } from "next/headers";
import { db, schema as s } from "@/db";
import { isAdmin } from "./auth";

export { hashPasscode, normalizePasscode, validatePasscode, verifyPasscode } from "./friend-passcode";

const COOKIE = "vb_friend";
const SHORT_MAX_AGE = 60 * 60 * 12; // 12 timer
const REMEMBER_MAX_AGE = 60 * 60 * 24 * 30; // 30 dage

function secret() {
  const raw = process.env.SESSION_SECRET;
  if (!raw || raw.length < 32) throw new Error("SESSION_SECRET mangler eller er for kort (mindst 32 tegn)");
  return new TextEncoder().encode(raw);
}

export async function createFriendSession(customerId: number, version: number, remember = true) {
  const maxAge = remember ? REMEMBER_MAX_AGE : SHORT_MAX_AGE;
  const token = await new SignJWT({ role: "friend", cid: customerId, ver: version })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/vores-venskab",
    maxAge,
  });
}

export async function destroyFriendSession() {
  (await cookies()).delete({ name: COOKIE, path: "/vores-venskab" });
}

export async function hasFriendAccess(customer: {
  id: number;
  friendPasscodeHash: string | null;
  friendPasscodeVersion: number;
}): Promise<{ granted: boolean; viaAdmin: boolean }> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (token && customer.friendPasscodeHash) {
    try {
      const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
      if (
        payload.role === "friend" &&
        payload.cid === customer.id &&
        payload.ver === customer.friendPasscodeVersion
      ) {
        return { granted: true, viaAdmin: false };
      }
    } catch {
      // udløbet eller ugyldig – tjek admin i stedet
    }
  }
  if (await isAdmin()) {
    return { granted: true, viaAdmin: true };
  }
  return { granted: false, viaAdmin: false };
}

/* ---------- Rate limiting ---------- */

const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 5;
const MAX_PER_CUSTOMER = 15;

export async function friendClientIpHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "ukendt";
  return createHash("sha256").update(`friend-ip:${ip}`).digest("base64url");
}

export async function friendLockedFor(customerId: number, ipHash: string): Promise<number> {
  const since = new Date(Date.now() - WINDOW_MS);
  const [mine, all] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)`, first: sql<number>`min(${s.friendPasscodeAttempts.createdAt})` })
      .from(s.friendPasscodeAttempts)
      .where(
        and(
          eq(s.friendPasscodeAttempts.customerId, customerId),
          eq(s.friendPasscodeAttempts.ipHash, ipHash),
          gt(s.friendPasscodeAttempts.createdAt, since),
        ),
      ),
    db
      .select({ n: sql<number>`count(*)`, first: sql<number>`min(${s.friendPasscodeAttempts.createdAt})` })
      .from(s.friendPasscodeAttempts)
      .where(and(eq(s.friendPasscodeAttempts.customerId, customerId), gt(s.friendPasscodeAttempts.createdAt, since))),
  ]);
  const blocked = mine[0].n >= MAX_PER_IP ? mine[0] : all[0].n >= MAX_PER_CUSTOMER ? all[0] : null;
  if (!blocked || !blocked.first) return 0;
  return Math.max(1, Math.ceil((blocked.first * 1000 + WINDOW_MS - Date.now()) / 60_000));
}

export async function recordFailedFriendAttempt(customerId: number, ipHash: string) {
  await db.insert(s.friendPasscodeAttempts).values({ customerId, ipHash });
  if (Math.random() < 0.1) {
    await db
      .delete(s.friendPasscodeAttempts)
      .where(lt(s.friendPasscodeAttempts.createdAt, new Date(Date.now() - 86_400_000)));
  }
}

export async function clearFriendAttempts(customerId: number, ipHash: string) {
  await db
    .delete(s.friendPasscodeAttempts)
    .where(and(eq(s.friendPasscodeAttempts.customerId, customerId), eq(s.friendPasscodeAttempts.ipHash, ipHash)));
}
