import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import Citro, { CitroError, verifyWebhookSignature } from "../src/index.js";

test("rejects malformed keys, detects environment", () => {
  assert.throws(() => new Citro("sk_test_123"));
  assert.equal(new Citro("citro_test_abc").environment, "test");
  assert.equal(new Citro("citro_live_abc").environment, "live");
});

test("payments.create sends auth + idempotency headers", async () => {
  let seen;
  const fakeFetch = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 201, json: async () => ({ id: "pay_test_1", status: "completed" }) };
  };
  const citro = new Citro("citro_test_abc", { fetch: fakeFetch });
  const payment = await citro.payments.create(
    { amount: 9900, method: "card", order_id: "order-1" },
    { idempotencyKey: "order-1" },
  );
  assert.equal(payment.status, "completed");
  assert.equal(seen.url, "https://api.citro.cc/v1/payments");
  assert.equal(seen.init.headers.Authorization, "Bearer citro_test_abc");
  assert.equal(seen.init.headers["Idempotency-Key"], "order-1");
});

test("API errors surface as CitroError with code", async () => {
  const fakeFetch = async () => ({
    ok: false, status: 409,
    json: async () => ({ error: "idempotency_conflict", message: "conflict" }),
  });
  const citro = new Citro("citro_test_abc", { fetch: fakeFetch });
  await assert.rejects(
    citro.payments.create({ amount: 100, method: "card" }),
    (e) => e instanceof CitroError && e.status === 409 && e.code === "idempotency_conflict",
  );
});

test("webhook signature verifies, tampering and replay fail", () => {
  const secret = "whsec_test";
  const body = JSON.stringify({ type: "payment.completed", id: "evt_1" });
  const t = 1_700_000_000;
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  const header = `t=${t},v1=${sig}`;
  assert.equal(verifyWebhookSignature(body, header, secret, { nowSec: t }), true);
  assert.equal(verifyWebhookSignature(Buffer.from(body), header, secret, { nowSec: t }), true);
  assert.equal(verifyWebhookSignature(body + " ", header, secret, { nowSec: t }), false);
  assert.equal(verifyWebhookSignature(body, header, "wrong", { nowSec: t }), false);
  assert.equal(verifyWebhookSignature(body, header, secret, { nowSec: t + 301 }), false);
  assert.equal(verifyWebhookSignature(body, "", secret, { nowSec: t }), false);
});
