import { eq } from "drizzle-orm";
import { db, schema as s } from "@/db";
import { button, esc, layout, send } from "./email";
import { SITE_URL } from "./site";
import { formatMonthly, nextProofTier, tierForProofs } from "./subscription";
import { approvedProofCount } from "./subscription-data";

/**
 * Kører hver morgen: på venskabsdagen får abonnenten en hilsen med sin nuværende pris
 * og en påmindelse om, at næste trin kræver et godkendt minde.
 */
export async function sendAnniversaryReminders(now = new Date()) {
  const subs = await db.query.friendshipSubscriptions.findMany({
    where: eq(s.friendshipSubscriptions.status, "aktiv"),
  });
  let sent = 0;
  for (const sub of subs) {
    const since = sub.friendsSince;
    if (since.getMonth() !== now.getMonth() || since.getDate() !== now.getDate()) continue;
    const years = now.getFullYear() - since.getFullYear();
    if (years < 1) continue;
    const proofs = await approvedProofCount(sub.customerId);
    const tier = tierForProofs(since, proofs, now);
    const next = nextProofTier(since, proofs, now);
    const customer = sub.customerId
      ? await db.query.customers.findFirst({ where: eq(s.customers.id, sub.customerId), columns: { insightToken: true } })
      : null;
    const link = customer?.insightToken ? `${SITE_URL}/vores-venskab/${customer.insightToken}` : `${SITE_URL}/abonnement`;
    const first = esc(sub.name.split(" ")[0]);
    await send(
      sub.email,
      `Tillykke med ${years} års venskab 🎂`,
      layout(
        `Tillykke med de ${years} år, ${first}! ${tier.emoji}`,
        `<p>Vi har kendt hinanden i ${years} år, og du er på trinnet <b>${esc(tier.name)}</b> til <b>${formatMonthly(tier.price)}</b> om måneden.</p>
        ${
          next
            ? `<p>Næste trin er <b>${next.emoji} ${esc(next.name)}</b> til ${formatMonthly(next.price)} om måneden. Skriv et minde på din side, så vurderer jeg det i Livets væv – og så falder prisen.</p>`
            : "<p>Du er på det højeste trin, dit kendskab til mig giver adgang til. 🫶</p>"
        }
        ${button(link, "Åbn min side")}`,
      ),
    );
    sent++;
  }
  return sent;
}
