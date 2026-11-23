# Triveni Wellness: Go-live setup

This guide takes the project from **demo mode** (data lives only in your browser) to **live mode** (Supabase database, real logins, data shared across devices). Allow about 45 minutes.

---

## 0. Try it in demo mode first

Serve the folder with any static server (it won't work from `file://`):

```bash
cd triveni
python3 -m http.server 8080      # then open http://localhost:8080
```

| Who | Email | Password |
|---|---|---|
| Client | neha@triveni.demo | Demo@123 |
| Admin | admin@triveni.demo | Admin@123 |

- Website: `/` · App: `/app/` · Admin: `/admin/`
- To reset the demo data, clear the site data in your browser.

---

## 1. Create the Supabase project

1. Go to https://supabase.com, choose **New project**, and pick region **Mumbai (ap-south-1)** so health data stays in India.
2. Save the database password somewhere safe.
3. Open **Project Settings → API Keys** and copy two values:
   - **Project URL**, e.g. `https://abcd.supabase.co`
   - **Publishable key** (`sb_publishable_…`). It's safe in the browser because RLS protects the data.
   - Never put the **secret key** (`sb_secret_…`) or legacy **service_role** key in the website.

> **Plan:** for 115 users the Free plan's limits are fine, but free projects pause after a week with no activity. Use **Pro** for the live clinic. It also adds daily backups.

## 2. Create the database

Open **SQL Editor → New query**. Paste and **Run** each file in order:

1. `supabase/migrations/001_schema.sql`: tables, booking rules, functions
2. `supabase/migrations/002_rls.sql`: Row Level Security and permissions
3. `supabase/migrations/003_seed.sql`: services and the Mon–Sat timetable
4. `supabase/migrations/004_security.sql`: rate limits and extra checks
5. Later, `005_require_admin_mfa.sql`: only after every staff member has set up 2-step login (see `docs/SECURITY.md`)

001–004 can be re-run safely.

**What the database enforces, whatever the app does:**

- Clients only ever see their own bookings, progress and membership.
- Staff and admin see everything. Only admins can change roles.
- Each slot holds at most its capacity, with no double-booking even if two people tap at the same moment.
- Clients can cancel or reschedule up to **3 hours** before a session. Staff can change bookings any time.
- Closed dates, Sundays and past times can't be booked.
- Guests (not signed in) can book, but can't read anything.

The test suite in `supabase/tests/` checks all of the above (41 checks). It was run against Postgres 16 during the build.

## 3. Authentication settings

Open **Authentication → URL Configuration**:

- **Site URL:** your live address, e.g. `https://triveniwellness.com/app/`
- **Redirect URLs:** add `https://triveniwellness.com/app/**` and `http://localhost:8080/app/**`

Open **Authentication → Providers → Email**:

- Keep **Confirm email** ON. New users must click the link before signing in.
- Minimum password length: 8.

Open **Authentication → Emails → SMTP**:

- The built-in email sender is rate-limited (a few emails per hour). Before launch, plug in a real SMTP service such as Resend, Brevo, Zoho or Gmail Workspace, so confirmation and reset emails always arrive.
- Customise the email templates with the Triveni name.

### Google sign-in

1. Go to https://console.cloud.google.com, create a project, and open **APIs & Services → OAuth consent screen**.
   - Choose External.
   - App name: Triveni Wellness. Add your logo and support email.
2. Open **Credentials → Create credentials → OAuth client ID**:
   - Type: **Web application**.
   - Authorised redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`
3. In Supabase, open **Authentication → Providers → Google**. Turn it on and paste the Client ID and Secret.

## 4. Connect the website to Supabase

Edit `assets/js/config.js`:

```js
SUPABASE_URL: 'https://abcd.supabase.co',
SUPABASE_KEY: 'sb_publishable_...',   // publishable key, never the secret key
```

The demo banner disappears and everything now uses the real database.

## 5. Make yourself admin

1. Open `/app/` and sign up with the clinic email, then confirm it.
2. In the **SQL Editor**, run:
   ```sql
   update public.profiles set role = 'admin' where email = 'YOUR-EMAIL@example.com';
   ```
3. Open `/admin/`.
4. Give receptionists the **staff** role from **Admin → Clients → (person) → role**. Staff can manage bookings, memberships, availability and services. Only admins can change roles.

## 6. Deploy (Vercel, free)

1. Push the `triveni` folder to a GitHub repo.
2. On https://vercel.com: **Add New → Project → import the repo**. Framework: **Other**. No build command. Output directory: `./`.
3. In **Settings → Domains**, add `triveniwellness.com`, then update your DNS as Vercel shows.
4. Every commit redeploys in about a minute.

Netlify or Cloudflare Pages work the same way. It's a plain static site.

## 7. Updating site content (`content/site-content.md`)

Phones, WhatsApp number, "65+ joined", the rating, the launch offer, display prices, testimonials, transformation stories, social links and store links all live in **one file**.

- Edit it on GitHub (the pencil icon) and commit. The site updates after the redeploy.
- Change only the text after the colon.
- Add a testimonial by copying an existing `- quote:` block.
- Leave `offer_ends` empty to hide the offer bar and countdown.

**Admin → Site content** shows what is currently live.

## 8. Payments (Razorpay): test mode now, live later

Until you configure Razorpay, **Join** creates a **membership request**. Staff see it in **Admin → Memberships**, collect payment (UPI or at the clinic), then press **Mark paid & activate**.

To switch on Razorpay checkout in **test mode**:

1. Sign up at https://dashboard.razorpay.com and stay in **Test Mode**. Copy the Key ID (`rzp_test_…`) and Key Secret.
2. Install the Supabase CLI. Then, in the `triveni` folder, run:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set RAZORPAY_KEY_ID=rzp_test_xxx RAZORPAY_KEY_SECRET=xxx RAZORPAY_WEBHOOK_SECRET=choose-a-long-random-string ALLOWED_ORIGINS=https://YOUR-DOMAIN,https://YOUR-PROJECT.vercel.app,http://localhost:8080
   supabase functions deploy razorpay-checkout
   supabase functions deploy razorpay-webhook --no-verify-jwt
   ```
3. In Razorpay, open **Settings → Webhooks → Add**:
   - URL: `https://<project>.supabase.co/functions/v1/razorpay-webhook`
   - Secret: the same `RAZORPAY_WEBHOOK_SECRET`
   - Events: `payment.captured`, `order.paid`, `payment.failed`
4. Put `RAZORPAY_KEY_ID: 'rzp_test_xxx'` in `assets/js/config.js`.
5. Test with Razorpay's test UPI ID `success@razorpay` or a test card.

The first monthly payment is charged at ₹599 and later ones at ₹999. Annual is ₹8,388. These amounts live in `supabase/functions/_shared/razorpay.ts`.

**Before going live:**

- Complete Razorpay KYC and switch the keys to `rzp_live_…`.
- Monthly auto-debit (true subscriptions with UPI AutoPay / e-mandate) is planned for the payments phase. Until then, renewals are a fresh payment, or **Extend** in admin.

## 9. Daily housekeeping (optional)

Open **Database → Extensions** and enable **pg_cron**. Then run:

```sql
select cron.schedule('expire-memberships', '30 0 * * *', $$ select public.expire_memberships() $$);
```

This marks memberships as expired 7 days after their renewal date.

## 10. Automations with n8n / Windmill (after the payment phase)

These need nothing extra in the app. Use **Database → Webhooks** in Supabase to call your n8n webhook URLs:

| Trigger (table · event) | n8n workflow |
|---|---|
| `bookings` · INSERT | WhatsApp/SMS + email confirmation; add to clinic Google Calendar |
| `bookings` · UPDATE (status → cancelled) | Notify client and reception |
| `memberships` · UPDATE (status → active) | Your existing onboarding flow: Drive folder, onboarding PDF (Gotenberg), welcome message |
| `profiles` · INSERT | Welcome message; add to the CRM sheet |

Scheduled n8n jobs to add:

- Reminders 24 h and 2 h before each session. Query `bookings` with the service-role key.
- Renewal reminders 3 days before `renews_at`.
- Weekly "log your progress" nudge.

> Run n8n on an always-on server (a small VPS or n8n Cloud) before relying on it for confirmations. A home PC behind ngrok will miss events when it's off.

## 11. Before launch checklist

- [ ] Real photos replace the AI composite crops in `assets/img/` (same file names).
- [ ] Real address, map link, email and social links in `site-content.md`.
- [ ] Testimonials and stories are real, with written consent on file.
- [ ] Privacy, Terms and Disclaimer reviewed by a lawyer (`legal/*.html`).
- [ ] SMTP configured; confirmation and reset emails tested.
- [ ] Google sign-in tested on a phone.
- [ ] Supabase Pro plan and backups on.
- [ ] Your admin account created; staff given the staff role.