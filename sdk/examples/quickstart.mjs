// CITRO quickstart (sandbox). Run: CITRO_API_KEY=citro_test_... node examples/quickstart.mjs
import Citro from "../src/index.js";

const citro = new Citro(process.env.CITRO_API_KEY);

const payment = await citro.payments.create(
  { amount: 9900, currency: "KRW", method: "card", order_id: "order-1024" },
  { idempotencyKey: "order-1024" },
);
console.log("created:", payment.id, payment.status);

const fetched = await citro.payments.retrieve(payment.id);
console.log("fetched:", fetched.id, fetched.status);
