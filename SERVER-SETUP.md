# AFFILUXSTORE free server setup (one-time, ~5 minutes, phone-friendly)

Code is ready in this repo. Two free Cloudflare dashboard steps activate it.
No payment card, no paid plan.

## 1. Newsletter collection (Cloudflare KV, free)
1. Sign in at dash.cloudflare.com (Anthony.aj3040@gmail.com).
2. Workers & Pages → KV → Create a namespace → name: `affiluxstore-newsletter`.
3. Workers & Pages → your Pages project (affiluxstore) → Settings →
   Functions → KV namespace bindings → Add binding:
   - Variable name: `NEWSLETTER_KV`
   - KV namespace: `affiluxstore-newsletter`
4. Redeploy (Deployments → Retry deployment, or merge any PR).
5. Test: sign up on https://affiluxstore.pages.dev — message should say
   "You are subscribed." Signups appear in the KV namespace keys (`sub:email`).

Until step 3 is done, /api/newsletter returns stored:false and the store
honestly saves signups on the visitor's device only.

## 2. Cross-visitor analytics (Cloudflare Web Analytics, free)
Option A (easiest for Pages): Workers & Pages → affiluxstore → Settings →
enable Web Analytics / "Enable" under Analytics — Cloudflare injects the
beacon automatically for Pages sites.
Option B: Analytics & Logs → Web Analytics → Add a site →
affiluxstore.pages.dev → copy the token from the snippet and set
CF_ANALYTICS_TOKEN in index.html to that token (public site code, safe).

## Notes
- Subscriber emails are never listed publicly; the API only accepts POST.
- Direct checkout/delivery still needs Paystack approval.

## 3. Zoomer store alerts (free, same KV binding — no extra setup)

The store sends small events to `POST /api/store-events`
(`functions/api/store-events.js`), stored in the same `NEWSLETTER_KV`
namespace as newsletter signups. No new binding, account or payment.

What is recorded:
- `visit` (once per browser session), `product_click`, `buy_click`
  → stored as `evt:summary:<ISO timestamp>:<id>` and counted in
  `count:<YYYY-MM-DD>:<type>`. Report these as daily summary counts,
  never one alert per visitor (anti-spam).
- `zoomer_enquiry` (Zoomer "Send question"), `problem_report`
  (Zoomer "Report a problem") and `client_error` (page error, max one
  per session) → stored as `evt:immediate:<ISO timestamp>:<id>`.
  These are the "alert Anthony now" events.
- Only the message the customer typed, the product name and the store
  room are stored. No name/email/device details; IP addresses are never
  stored (a day-salted hash is used only for rate limiting).
- `GET /api/store-events` returns 405: customer messages are never
  listed publicly and are not shown in the hidden `#/admin` page.

How alerts reach Anthony (honest route): the store itself does not send
SMS, email or WhatsApp. Aj's scheduled check reads new
`evt:immediate:*` keys and messages Anthony (WhatsApp/Gmail), plus a
daily summary from the `count:*` keys. Reading the keys needs Anthony's
own Cloudflare access, either:
- Dashboard: dash.cloudflare.com → Workers & Pages → KV →
  `affiluxstore-newsletter` → look for keys starting `evt:immediate:`, or
- Cloudflare API / Muse Cloudflare connector once Anthony connects it:
  list KV keys with prefix `evt:immediate:` (and `count:` for summaries),
  fetch each new key's value, and keep a watermark of the last timestamp
  already reported so nothing is alerted twice.
Events expire after 90 days; daily counters after 180 days.

### Zoomer self-improvement loop (weak-point log)
- `search_no_result` (search term that found nothing) and
  `zoomer_fallback` (typed Zoomer question Zoomer could not match) are
  stored as `evt:weakpoint:<ISO timestamp>:<id>`, plus daily `count:*`
  counters. Together with `product_click`, `zoomer_enquiry` and
  `problem_report` events, Aj's review summarises the weak points:
  top no-result search terms, unanswered Zoomer questions, products
  people click but do not buy, and recurring problems.
- Aj then proposes/applies safe upgrades (better Zoomer answers,
  synonyms, product clarity) through the normal branch/PR route.
  Live merges and any spending still need Anthony's approval unless he
  pre-approves a specific upgrade. Zoomer does NOT deploy code
  autonomously, and no upgrade is claimed live without verification.
