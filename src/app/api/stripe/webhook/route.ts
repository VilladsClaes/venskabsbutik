import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema as s } from "@/db";
import { sendPaymentFailedEmails } from "@/lib/email";
import { getSettings } from "@/lib/queries";
import { registerPayment } from "@/lib/order-payments";
import { getStripe } from "@/lib/stripe";
import { processStripeCheckoutEvent } from "@/lib/stripe-webhook";

// Stripe kalder denne adresse, når en kunde har betalt. Signaturen tjekkes,
// så ingen kan forfalske en betaling.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) return new Response("Mangler opsætning", { status: 400 });

  const body = await req.text();
  let event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch {
    return new Response("Ugyldig signatur", { status: 400 });
  }

  if (
    event.type === "checkout.session.completed" ||
    event.type === "checkout.session.async_payment_succeeded" ||
    event.type === "checkout.session.async_payment_failed"
  ) {
    const session = event.data.object;
    const result = await processStripeCheckoutEvent(event.type, session, {
      onPaymentSucceeded: async ({ orderId, amount, sessionId }) => {
        await registerPayment({
          orderId,
          amount,
          method: "stripe",
          reference: sessionId,
          note: "Betalt via Stripe",
        });
      },
      onPaymentFailed: async ({ orderId, sessionId }) => {
        const order = await db.query.orders.findFirst({
          where: and(
            eq(s.orders.id, orderId),
            eq(s.orders.stripeSessionId, sessionId),
            eq(s.orders.status, "afventer_betaling"),
            eq(s.orders.paymentMethod, "stripe"),
          ),
          with: { customer: true, items: true },
        });
        if (!order) return;
        const settings = await getSettings();
        await sendPaymentFailedEmails(order, settings.contactEmail);
      },
    });
    if (result === "paid") {
      revalidatePath("/", "layout");
    }
  }
  return Response.json({ received: true });
}
