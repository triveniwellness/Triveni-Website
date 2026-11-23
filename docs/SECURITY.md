# Triveni Wellness: Security

Audit date: 21 Nov 2026. This covers what the code already does and the settings you must switch on in the dashboards.

## What the code already does

| #   | Area                          | Status                  | How                                                                                                                                                                                                                                                                                                                  |
| --- | ----------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | API keys                      | Done                    | Browser holds only the **publishable** key (public by design; RLS protects data). The site refuses to start if a secret key is ever pasted into `config.js`. Razorpay secret and Supabase secret key live only in Supabase secrets.                                                                                  |
| 2   | Environment variables         | Done                    | No `.env` in the website. Edge functions read `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ALLOWED_ORIGINS` from Supabase secrets; Supabase injects its own keys.                                                                                                                           |
| 3   | Admin routes                  | Done                    | Admin data is protected by the database, not the page: non-staff get nothing even if they open `/admin/`. Staff must pass **2-step login** (authenticator app). `/admin/` is `noindex` and never cached. Optional `005_require_admin_mfa.sql` makes the database itself refuse staff powers without the second step. |
| 4   | Authentication                | Done (+ settings below) | Supabase Auth with PKCE, email confirmation, Google OAuth, 8–72 character passwords, password reset by email.                                                                                                                                                                                                        |
| 5   | Users see only their own data | Done                    | Row Level Security on all 9 tables; tested (41 + 10 checks).                                                                                                                                                                                                                                                         |
| 6   | Form sanitising               | Done                    | Length limits on every input, phone/name/mode validation in the browser **and** in the database (check constraints + function validation).                                                                                                                                                                           |
| 7   | XSS                           | Done                    | All user text is HTML-escaped; links from `site-content.md` must be `http(s)` (blocks `javascript:`); strict Content-Security-Policy with no inline scripts. Tested with injected `<img onerror>`, `<svg onload>`, `<script>` payloads.                                                                              |
| 8   | Rate limiting                 | Done                    | Database limits: 20 bookings/hour per IP for guests, 15/hour per account, 30 changes/hour, 5 membership requests/day. Staff exempt. Supabase Auth has its own login/signup limits (settings below).                                                                                                                  |
| 9   | CORS                          | Done                    | Payment function only answers browsers from origins in `ALLOWED_ORIGINS`. Webhook is server-to-server and checks Razorpay's signature.                                                                                                                                                                               |
| 10  | Security headers              | Done                    | `vercel.json`: Content-Security-Policy, HSTS, X-Frame-Options DENY, frame-ancestors none, nosniff, Referrer-Policy, Permissions-Policy, COOP.                                                                                                                                                                        |
| 11  | Debug mode                    | Done                    | No debug flags. Demo mode (fake logins) only runs on `localhost`; on a real address without keys the site refuses instead.                                                                                                                                                                                           |
| 12  | Dependencies                  | Done                    | Only two runtime libraries: supabase-js pinned to **2.119.0**, Razorpay Checkout (loaded only on payment). No npm packages.                                                                                                                                                                                          |
| 13  | Unused files                  | Done                    | Unused image removed.                                                                                                                                                                                                                                                                                                |
| 14  | Exposed files                 | Done                    | `.vercelignore` keeps `supabase/`, `docs/`, `README.md` and all `.sql` off the website.                                                                                                                                                                                                                              |
| 15  | Database                      | Done (+ settings below) | RLS everywhere, all writes to bookings/memberships via checked functions, advisory locks against double-booking, functions use fixed `search_path`, rate-limit table hidden.                                                                                                                                         |
| 16  | Password hashing              | Done                    | Supabase Auth hashes passwords with bcrypt; the app never sees or stores them. (Demo mode keeps fake passwords in your own browser only.)                                                                                                                                                                            |
| 17  | Audit                         | Done                    | This document; tests in `supabase/tests/`.                                                                                                                                                                                                                                                                           |

## Settings you must switch on (one time)

**Supabase → Authentication**

- _Sign In / Providers → Email_: Confirm email **ON**, minimum password length **8**, password requirements **letters and digits**.
- _Multi-Factor_: make sure **TOTP (authenticator app)** is enabled.
- _Rate Limits_: keep defaults; lower "sign-ups and sign-ins" if you see abuse.
- _Attack Protection_: leaked-password protection (Pro plan). CAPTCHA (Cloudflare Turnstile) can be added later; it needs a small code change.

**Supabase → Database**

- Run `004_security.sql` (rate limits) now.
- _Advisors → Security Advisor_: run it; expected result is no errors. An info note that `rate_limits` has RLS but no policies is intentional.
- After every staff member has set up 2-step login, run `005_require_admin_mfa.sql`.

**Supabase → Edge Function secrets** (when payments go live)

```
supabase secrets set ALLOWED_ORIGINS=https://YOUR-DOMAIN,https://YOUR-PROJECT.vercel.app,http://localhost:8080
```

**Accounts that control the site: turn on 2-step login for each**

- Supabase account, GitHub account, Vercel account, the Google account that owns the Cloud project, your domain registrar.
- Anyone with these logins can change the whole site; this matters more than any code setting.

**Vercel**

- Keep the GitHub repo **Private**.
- Never add secret keys to Vercel; the site needs none.

## If something leaks

- **Publishable key:** not a secret. Rotate it in Supabase if you like and update `config.js`.
- **Secret key or service_role key:** rotate it immediately in Supabase → Project Settings → API Keys, then redeploy edge functions.
- **Razorpay secret:** regenerate it in the Razorpay dashboard and run `supabase secrets set` again.
- **Staff password:** reset it. With 005 applied, a password alone is not enough to use staff powers.
- **A staff member lost their phone (2-step login):** Supabase → Authentication → Users → that user → remove the MFA factor. They set it up again at next login.
