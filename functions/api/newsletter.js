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

export async function onRequestPost({ request, env }) {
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
