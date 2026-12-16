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
