// AFFILUXSTORE newsletter server (Cloudflare Pages Function, free tier)
// POST /api/newsletter  {name?, email, ref?, website? (honeypot)}
// Stores signups in KV binding NEWSLETTER_KV when bound in the
// Cloudflare Pages dashboard (Settings > Functions > KV namespace bindings).
// Until the binding exists it returns {ok:true, stored:false} so the
// storefront keeps its honest on-device fallback message.
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function hashText(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function onRequestPost({ request, env }) {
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
  if (length > 2048) return json({ ok: false, error: "Message too large." }, 413);
  let data;
  try {
    data = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  // Honeypot: real visitors never fill the hidden "website" field.
  if (data.website) return json({ ok: true, stored: false });
  const email = String(data.email || "").trim().toLowerCase().slice(0, 254);
  const name = String(data.name || "").trim().slice(0, 80);
  const ref = String(data.ref || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  if (!EMAIL_RE.test(email)) {
    return json({ ok: false, error: "Please enter a valid email address." }, 422);
  }
  if (!env || !env.NEWSLETTER_KV) {
    return json({ ok: true, stored: false, reason: "kv_not_bound" });
  }
  // Best-effort rate limit: 5 signups per hashed IP per 10 minutes.
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const bucket = Math.floor(now.getTime() / 1000 / 600);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const rlKey = "rl:" + (await hashText(day + "|" + ip + "|newsletter")) + ":" + bucket;
  const seen = Number((await env.NEWSLETTER_KV.get(rlKey)) || 0);
  if (seen >= 5) return json({ ok: false, error: "Too many signups. Please wait a few minutes." }, 429);
  await env.NEWSLETTER_KV.put(rlKey, String(seen + 1), { expirationTtl: 1200 });
  const key = "sub:" + email;
  const existing = await env.NEWSLETTER_KV.get(key);
  if (!existing) {
    await env.NEWSLETTER_KV.put(
      key,
      JSON.stringify({ name, email, ref, t: Date.now() })
    );
  }
  return json({ ok: true, stored: true, duplicate: !!existing });
}

export async function onRequestGet() {
  // No public listing of subscriber emails.
  return json({ ok: false, error: "Method not allowed." }, 405);
}
