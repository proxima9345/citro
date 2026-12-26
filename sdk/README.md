# @citro/sdk (draft)

CITRO 결제 오케스트레이션 API의 JavaScript 클라이언트 초안입니다.
아직 npm에 배포되지 않았으며, 파일럿 단계에서 레포 안에서만 준비 중입니다.

CITRO는 자금을 보유·정산하지 않습니다. 결제 승인과 정산은 기존 PG가 수행합니다.

## 사용법

```js
import Citro, { verifyWebhookSignature } from "@citro/sdk";

const citro = new Citro(process.env.CITRO_API_KEY); // citro_test_… / citro_live_…

const payment = await citro.payments.create(
  { amount: 9900, currency: "KRW", method: "card", order_id: "order-1024" },
  { idempotencyKey: "order-1024" },
);

const fetched = await citro.payments.retrieve(payment.id);
const list = await citro.payments.list({ limit: 20, status: "completed" });
const canceled = await citro.payments.cancel(payment.id, { reason: "customer request" });
```

## 웹훅 검증

```js
app.post("/webhooks/citro", express.raw({ type: "*/*" }), (req, res) => {
  const ok = verifyWebhookSignature(
    req.body, // raw body Buffer
    req.headers["citro-signature"],
    process.env.CITRO_WEBHOOK_SECRET,
  );
  if (!ok) return res.status(400).send("invalid signature");
  const event = JSON.parse(req.body.toString("utf8"));
  res.status(200).send("ok");
});
```

## 샌드박스 시나리오

테스트 키에서는 `metadata.simulate`로 결과를 재현할 수 있습니다:
`success`(기본) · `declined` · `insufficient_funds` · `expired_card`

## 테스트

```bash
node --test test/*.test.js
```

문서: https://citro.cc/docs/
