import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * CITRO SDK (draft).
 * Payment orchestration API client. CITRO never holds or settles funds;
 * approval and settlement are handled by existing payment gateways.
 */

export class CitroError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.name = "CitroError";
    this.status = status;
    this.code = code;
  }
}

export class Citro {
  /**
   * @param {string} apiKey  citro_test_… or citro_live_…
   * @param {{ baseUrl?: string, fetch?: typeof fetch }} [options]
   */
  constructor(apiKey, options = {}) {
    if (!apiKey || !/^citro_(test|live)_/.test(apiKey)) {
      throw new Error("API key must start with citro_test_ or citro_live_");
    }
    this.apiKey = apiKey;
    this.environment = apiKey.startsWith("citro_live_") ? "live" : "test";
    this.baseUrl = (options.baseUrl || "https://api.citro.cc").replace(/\/$/, "");
    this.fetch = options.fetch || globalThis.fetch;

    this.payments = {
      /** Create a payment. Pass idempotencyKey to make retries safe. */
      create: (params, opts = {}) =>
        this.#request("POST", "/v1/payments", params, opts),
      /** Fetch one payment by id. */
      retrieve: (id) => this.#request("GET", `/v1/payments/${encodeURIComponent(id)}`),
      /** List payments. opts: { limit, offset, status } */
      list: (opts = {}) => {
        const q = new URLSearchParams(
          Object.entries(opts).filter(([, v]) => v !== undefined),
        );
        const qs = q.toString();
        return this.#request("GET", `/v1/payments${qs ? `?${qs}` : ""}`);
      },
      /** Cancel (refund) a completed payment. Omit amount for full cancel. */
      cancel: (id, params = {}, opts = {}) =>
        this.#request("POST", `/v1/payments/${encodeURIComponent(id)}/cancel`, params, opts),
    };
  }

  async #request(method, path, body, opts = {}) {
    const headers = {
      Authorization: `Bearer ${this.apiKey}`,
      "Content-Type": "application/json",
    };
    if (opts.idempotencyKey) headers["Idempotency-Key"] = opts.idempotencyKey;
    const res = await this.fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new CitroError(res.status, data.error || "internal_error", data.message);
    }
    return data;
  }
}

/**
 * Verify a CITRO webhook signature.
 * Header format: `citro-signature: t=<unix>,v1=<hex>`
 * where v1 = HMAC-SHA256(secret, "<t>.<rawBody>").
 *
 * @param {Buffer|string} rawBody  Exact raw request body (never re-serialized JSON)
 * @param {string} header          Value of the citro-signature header
 * @param {string} secret          Webhook signing secret
 * @param {{ toleranceSec?: number, nowSec?: number }} [options]
 * @returns {boolean}
 */
export function verifyWebhookSignature(rawBody, header, secret, options = {}) {
  if (!header || !secret) return false;
  const toleranceSec = options.toleranceSec ?? 300;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  const parts = Object.fromEntries(
    String(header).split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > toleranceSec) return false;
  if (!parts.v1) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), "utf8");
  const expected = createHmac("sha256", secret)
    .update(`${t}.`, "utf8")
    .update(body)
    .digest();
  let presented;
  try {
    presented = Buffer.from(parts.v1, "hex");
  } catch {
    return false;
  }
  return presented.length === expected.length && timingSafeEqual(presented, expected);
}

export default Citro;
