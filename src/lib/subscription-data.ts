import { and, count, desc, eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { PROOF_SOURCE } from "./subscription";

/** Antal godkendte minder fra vennen – hvert minde giver ét trin ned ad abonnementsstigen */
export async function approvedProofCount(customerId: number | null | undefined) {
  if (!customerId) return 0;
  const [row] = await db
    .select({ n: count() })
    .from(s.interactions)
    .where(
      and(
        eq(s.interactions.customerId, customerId),
        eq(s.interactions.source, PROOF_SOURCE),
        eq(s.interactions.approved, true),
      ),
    );
  return row?.n ?? 0;
}

/** Godkendte minder pr. kunde – til lister over flere abonnenter */
export async function approvedProofCounts() {
  const rows = await db
    .select({ customerId: s.interactions.customerId, n: count() })
    .from(s.interactions)
    .where(and(eq(s.interactions.source, PROOF_SOURCE), eq(s.interactions.approved, true)))
    .groupBy(s.interactions.customerId);
  return new Map(rows.map((r) => [r.customerId, r.n]));
}

export async function getSubscriptionForCustomer(customerId: number) {
  return db.query.friendshipSubscriptions.findFirst({
    where: eq(s.friendshipSubscriptions.customerId, customerId),
    orderBy: desc(s.friendshipSubscriptions.createdAt),
  });
}
