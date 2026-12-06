export type CheckoutSessionPayload = {
  id: string;
  metadata: Record<string, string> | null;
  client_reference_id: string | null;
  payment_status: string;
  amount_total: number | null;
};

type CheckoutWebhookHandlers = {
  onPaymentSucceeded: (input: { orderId: number; amount: number; sessionId: string }) => Promise<void>;
  onPaymentFailed: (input: { orderId: number; sessionId: string }) => Promise<void>;
};

export async function processStripeCheckoutEvent(
  type: string,
  session: CheckoutSessionPayload,
  handlers: CheckoutWebhookHandlers,
): Promise<"paid" | "failed" | "ignored"> {
  const orderId = Number(session.metadata?.orderId ?? session.client_reference_id);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return "ignored";

  if (type === "checkout.session.async_payment_failed") {
    await handlers.onPaymentFailed({ orderId, sessionId: session.id });
    return "failed";
  }

  if (
    (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") &&
    session.payment_status === "paid" &&
    session.amount_total !== null &&
    session.amount_total > 0
  ) {
    await handlers.onPaymentSucceeded({ orderId, amount: session.amount_total, sessionId: session.id });
    return "paid";
  }

  return "ignored";
}
