import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const PASSCODE_MIN = 4;
export const PASSCODE_MAX = 128;

const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 } as const;
const HASH_RE = /^scrypt:v1:([0-9a-f]{32}):([0-9a-f]{128})$/;

export function normalizePasscode(input: string): string {
  return input.trim();
}

export function validatePasscode(input: string): { ok: true; value: string } | { ok: false; error: string } {
  const value = normalizePasscode(input);
  if (value.length < PASSCODE_MIN) {
    return { ok: false, error: "Skriv mindst 4 tegn (fx en 4-cifret pinkode eller et kodeord)" };
  }
  if (value.length > PASSCODE_MAX) {
    return { ok: false, error: "Koden må højst være 128 tegn" };
  }
  return { ok: true, value };
}

export function hashPasscode(input: string): string {
  const value = normalizePasscode(input);
  const salt = randomBytes(16);
  const derived = scryptSync(value, salt, 64, SCRYPT_OPTS);
  return `scrypt:v1:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPasscode(input: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const match = HASH_RE.exec(stored);
  if (!match) return false;
  const [, saltHex, hashHex] = match;
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(normalizePasscode(input), salt, 64, SCRYPT_OPTS);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
