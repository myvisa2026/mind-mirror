const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();
app.use(express.json({ limit: "32kb" }));
app.use(express.static(path.join(__dirname, "public")));

const {
  PAYPAL_CLIENT_ID,
  PAYPAL_CLIENT_SECRET,
  PAYPAL_WEBHOOK_ID = "",
  PAYPAL_ENV = "live",
  BASE_URL
} = process.env;

const apiBase = PAYPAL_ENV === "sandbox"
  ? "https://api-m.sandbox.paypal.com"
  : "https://api-m.paypal.com";

const orders = new Map(); // Replace with persistent database before launch at scale.

async function paypalAccessToken() {
  if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) throw new Error("PayPal API credentials are not configured.");
  const basic = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString("base64");
  const r = await fetch(`${apiBase}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials"
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error_description || "PayPal authentication failed.");
  return data.access_token;
}

function validAnswers(a) {
  return Array.isArray(a) && a.length === 10 && a.every(v => Number.isInteger(v) && v >= 0 && v <= 3);
}

app.post("/api/create-order", async (req, res) => {
  try {
    if (!validAnswers(req.body.answers)) return res.status(400).json({ error: "Quiz answers are missing or invalid." });
    const access = await paypalAccessToken();
    const r = await fetch(`${apiBase}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${access}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": crypto.randomUUID()
      },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [{
          reference_id: "MIND-MIRROR-REPORT",
          description: "MIND / MIRROR — Personal Thinking Style Report",
          custom_id: crypto.randomUUID(),
          amount: { currency_code: "USD", value: "1.00" }
        }],
        payment_source: {
          paypal: {
            experience_context: {
              brand_name: "MIND / MIRROR",
              user_action: "PAY_NOW",
              return_url: `${(BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "")}/?payment=success`,
              cancel_url: `${(BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "")}/?payment=cancelled`
            }
          }
        }
      })
    });
    const data = await r.json();
    if (!r.ok) return res.status(502).json({ error: data.message || "PayPal could not create the order." });
    const approve = (data.links || []).find(x => x.rel === "payer-action" || x.rel === "approve");
    if (!approve) return res.status(502).json({ error: "PayPal did not return an approval link." });
    orders.set(data.id, { answers: req.body.answers, status: "CREATED", createdAt: Date.now() });
    res.json({ orderId: data.id, approveUrl: approve.href });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/capture-order", async (req, res) => {
  try {
    const orderId = String(req.body.orderId || "");
    if (!/^[A-Z0-9-]{8,}$/i.test(orderId)) return res.status(400).json({ error: "Invalid order ID." });
    const record = orders.get(orderId);
    if (!record) return res.status(404).json({ error: "This order is not associated with this quiz session. Restart the quiz and contact support if you were charged." });
    if (record.status === "COMPLETED") return res.json({ status: "COMPLETED" });
    const access = await paypalAccessToken();
    const r = await fetch(`${apiBase}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", "PayPal-Request-Id": `capture-${orderId}` }
    });
    const data = await r.json();
    const capture = data.purchase_units?.[0]?.payments?.captures?.[0];
    const correct = data.status === "COMPLETED" && capture?.status === "COMPLETED" &&
      capture?.amount?.currency_code === "USD" && capture?.amount?.value === "1.00";
    if (!r.ok || !correct) return res.status(402).json({ error: "PayPal has not confirmed a completed payment for USD 1.00.", paypalStatus: data.status || capture?.status || "UNKNOWN" });
    record.status = "COMPLETED";
    record.captureId = capture.id;
    res.json({ status: "COMPLETED", captureId: capture.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Webhook endpoint: verify authenticity with PayPal before acting on an event.
// This endpoint logs completed captures; the capture endpoint above performs the actual order-specific unlock.
app.post("/api/paypal-webhook", async (req, res) => {
  try {
    if (!PAYPAL_WEBHOOK_ID) return res.status(503).send("Webhook ID not configured.");
    const h = req.headers;
    const access = await paypalAccessToken();
    const verify = await fetch(`${apiBase}/v1/notifications/verify-webhook-signature`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        auth_algo: h["paypal-auth-algo"],
        cert_url: h["paypal-cert-url"],
        transmission_id: h["paypal-transmission-id"],
        transmission_sig: h["paypal-transmission-sig"],
        transmission_time: h["paypal-transmission-time"],
        webhook_id: PAYPAL_WEBHOOK_ID,
        webhook_event: req.body
      })
    });
    const verification = await verify.json();
    if (!verify.ok || verification.verification_status !== "SUCCESS") return res.status(400).send("Invalid PayPal webhook signature.");
    if (req.body.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      console.log("Verified completed PayPal capture:", req.body.resource?.id, req.body.resource?.amount);
    }
    res.sendStatus(200);
  } catch (e) {
    console.error("Webhook verification error:", e.message);
    res.sendStatus(500);
  }
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "mind-mirror" }));
app.get("*", (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`MIND / MIRROR listening on ${port}`));
