import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { processStripeCheckoutEvent, type CheckoutSessionPayload } from "../src/lib/stripe-webhook";

const session: CheckoutSessionPayload = {
  id: "cs_test_123",
  metadata: { orderId: "42" },
  client_reference_id: null,
  payment_status: "paid",
  amount_total: 540,
};

describe("processStripeCheckoutEvent", () => {
  it("registers a completed paid checkout", async () => {
    let payment: { orderId: number; amount: number; sessionId: string } | undefined;
    const result = await processStripeCheckoutEvent("checkout.session.completed", session, {
      onPaymentSucceeded: async (input) => {
        payment = input;
      },
      onPaymentFailed: async () => assert.fail("unexpected payment failure"),
    });

    assert.equal(result, "paid");
    assert.deepEqual(payment, { orderId: 42, amount: 540, sessionId: "cs_test_123" });
  });

  it("notifies on a delayed payment failure without registering money", async () => {
    let failed: { orderId: number; sessionId: string } | undefined;
    const result = await processStripeCheckoutEvent(
      "checkout.session.async_payment_failed",
      { ...session, payment_status: "unpaid" },
      {
        onPaymentSucceeded: async () => assert.fail("failed payment must not be registered"),
        onPaymentFailed: async (input) => {
          failed = input;
        },
      },
    );

    assert.equal(result, "failed");
    assert.deepEqual(failed, { orderId: 42, sessionId: "cs_test_123" });
  });

  it("ignores unpaid, malformed, and unrelated checkout events", async () => {
    const ignored = async (type: string, current: CheckoutSessionPayload) =>
      processStripeCheckoutEvent(type, current, {
        onPaymentSucceeded: async () => assert.fail("unexpected successful payment"),
        onPaymentFailed: async () => assert.fail("unexpected failed payment"),
      });

    assert.equal(await ignored("checkout.session.completed", { ...session, payment_status: "unpaid" }), "ignored");
    assert.equal(await ignored("checkout.session.completed", { ...session, amount_total: 0 }), "ignored");
    assert.equal(
      await ignored("checkout.session.completed", { ...session, metadata: { orderId: "invalid" } }),
      "ignored",
    );
    assert.equal(await ignored("customer.updated", session), "ignored");
  });
});
