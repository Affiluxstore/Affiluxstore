// AFFILUXSTORE store-alert pipeline (Cloudflare Pages Function, free tier)
//
// POST /api/store-events  {type, product?, message?, room?, session?, website? (honeypot)}
// GET  /api/store-events  -> 405. Events are NEVER listed publicly, because
// Zoomer enquiries / problem reports contain messages customers typed.
//
// Storage: the existing NEWSLETTER_KV binding (same KV namespace as
// /api/newsletter). Key patterns a checker (Aj scheduled check, or Anthony
// in the Cloudflare dashboard) reads:
//   evt:immediate:<ISO timestamp>:<id>  zoomer_enquiry | problem_report | client_error
//                                        -> alert Anthony straight away
//   evt:summary:<ISO timestamp>:<id>    visit | product_click | buy_click
//                                        -> summarise as counts, do not alert per event
//   evt:weakpoint:<ISO timestamp>:<id>  search_no_result | zoomer_fallback
//                                        -> Zoomer self-improvement log: Aj
//                                           summarises weak points for review;
//                                           upgrades still need Anthony approval
//   count:<YYYY-MM-DD>:<type>           daily counter (best-effort, KV is
//                                        eventually consistent) for summaries
//   rl:<hash>:<window>                  rate-limit buckets (hashed, short TTL)
//
// Honest limits: this function stores alerts; it does NOT send SMS, email
// or WhatsApp by itself. Notification happens when Aj's scheduled check
// reads new evt:immediate:* keys (Cloudflare dashboard or Cloudflare API)
// and messages Anthony. No personal data is stored beyond the message a
// customer typed into Zoomer plus the product/page they were viewing.
// IP addresses are never stored (only a salted-by-day hash for rate limits).

const TYPES = {
  visit: "summary",
  product_click: "summary",
  buy_click: "summary",
  zoomer_enquiry: "immediate",
  search_no_result: "weakpoint",
  zoomer_fallback: "weakpoint",
  problem_report: "immediate",
  client_error: "immediate",
};
// Per hashed-IP limits: [max events, window seconds]
const LIMITS = {
  visit: [12, 600],
  product_click: [60, 600],
  buy_click: [30, 600],
  zoomer_enquiry: [5, 600],
  problem_report: [5, 600],
  client_error: [5, 600],
  search_no_result: [20, 600],
  zoomer_fallback: [10, 600],
};
const EVENT_TTL = 90 * 24 * 3600; // keep events 90 days
const COUNT_TTL = 180 * 24 * 3600; // keep daily counters 180 days

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function clean(value, max) {
  return String(value == null ? "" : value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, max);
}

async function hashText(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function onRequestPost({ request, env }) {
  // Same-site only when an Origin header is present (browsers always send
  // one on POST). Direct test calls without Origin are still rate-limited.
  const origin = request.headers.get("Origin");
  if (origin) {
    try {
      if (new URL(origin).host !== new URL(request.url).host) {
        return json({ ok: false, error: "Cross-site requests are not accepted." }, 403);
      }
    } catch {
      return json({ ok: false, error: "Invalid request." }, 400);
    }
  }
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 4096) return json({ ok: false, error: "Message too large." }, 413);

  let data;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  // Honeypot: real visitors never fill the hidden "website" field.
  if (data.website) return json({ ok: true, stored: false });

  const type = clean(data.type, 32);
  const priority = TYPES[type];
  if (!priority) return json({ ok: false, error: "Unknown event type." }, 422);

  const message = clean(data.message, 1000);
  if ((type === "zoomer_enquiry" || type === "problem_report" || type === "zoomer_fallback") && message.length < 3) {
    return json({ ok: false, error: "Please write a short message first." }, 422);
  }
  const product = clean(data.product, 160);
  const room = clean(data.room, 40).replace(/[^A-Za-z0-9_/-]/g, "");
  // Random per-session id from the browser (not a name, email or device id).
  const session = clean(data.session, 40).replace(/[^A-Za-z0-9_-]/g, "");

  if (!env || !env.NEWSLETTER_KV) {
    return json({ ok: true, stored: false, reason: "kv_not_bound", priority });
  }
  const kv = env.NEWSLETTER_KV;
  const now = new Date();
  const iso = now.toISOString();
  const day = iso.slice(0, 10);

  // Best-effort rate limit per hashed IP + type (KV is eventually
  // consistent, so this blunts floods rather than guaranteeing a cap).
  const [max, windowSec] = LIMITS[type];
  const bucket = Math.floor(now.getTime() / 1000 / windowSec);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rlKey = "rl:" + (await hashText(day + "|" + ip + "|" + type)) + ":" + bucket;
  const seen = Number((await kv.get(rlKey)) || 0);
  if (seen >= max) {
    return json({ ok: false, error: "Too many messages. Please wait a few minutes, or use WhatsApp help." }, 429);
  }
  await kv.put(rlKey, String(seen + 1), { expirationTtl: windowSec * 2 });

  const id = crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  const event = { id, type, priority, t: now.getTime(), iso, product, room, session };
  if (message) event.message = message;
  await kv.put("evt:" + priority + ":" + iso + ":" + id, JSON.stringify(event), {
    expirationTtl: EVENT_TTL,
  });

  // Daily counter for summary reporting (visits/clicks are reported as
  // counts, never as one alert per visitor).
  const countKey = "count:" + day + ":" + type;
  const count = Number((await kv.get(countKey)) || 0);
  await kv.put(countKey, String(count + 1), { expirationTtl: COUNT_TTL });

  return json({ ok: true, stored: true, priority, id });
}

export async function onRequestGet() {
  // No public listing: enquiries contain customer-typed messages.
  // Read evt:immediate:* / evt:summary:* / count:* in the Cloudflare
  // dashboard (Workers & Pages > KV > affiluxstore-newsletter) or via
  // the Cloudflare API with Anthony's own account credentials.
  return json({ ok: false, error: "Method not allowed." }, 405);
}
