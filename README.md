# Triveni Wellness: website, app and admin

A plain HTML/CSS/JavaScript project with no build step and no npm. Supabase provides the database and logins. It deploys as a static site.

| Path                      | What it is                                                             |
| ------------------------- | ---------------------------------------------------------------------- |
| `/`                       | Marketing website (all sections from the design)                       |
| `/app/`                   | Client app, installable on phones (PWA)                                |
| `/admin/`                 | Staff and admin panel                                                  |
| `/legal/`                 | Privacy Policy, Terms & Conditions, Disclaimer                         |
| `content/site-content.md` | **Edit this** for phones, ratings, the offer, testimonials and stories |
| `assets/js/config.js`     | Supabase and Razorpay keys (empty = demo mode)                         |
| `supabase/`               | Database migrations, RLS, tests, Razorpay edge functions               |
| `docs/SETUP.md`           | Step-by-step go-live guide                                             |
| `docs/SECURITY.md`        | Security audit and the dashboard settings to switch on                 |

## What works now

**App**

- Sign-up and sign-in with email or Google, forgot/reset password, and guest mode.
- 3-step booking with real availability and capacity per slot. It also works for guests.
- **My Bookings:** upcoming and past sessions, cancel or reschedule (up to 3 hours before), add to calendar.
- **Progress tracking:** daily check-in for weight, sleep, water, mood, energy, stress and notes, with trend charts and history. Share the latest check-in with the care team on WhatsApp.
- **Membership:**
  - Demo checkout in demo mode.
  - Razorpay test checkout once keys are added.
  - Otherwise a membership request that staff approve.
- **Chat with your care team** opens WhatsApp.
- Services, pillars, stories, insights, about and contact.

**Admin**

- Dashboard and bookings: filters, status, CSV export, walk-in bookings.
- Clients, with each client's progress charts.
- Memberships: approve, extend, cancel.
- Weekly timetable and capacity, holidays, services.
- Roles: client, staff, admin.

**Database:** every rule is enforced in Postgres with Row Level Security. Run `supabase/tests` to verify (41 checks).

## Run locally

```bash
python3 -m http.server 8080   # open http://localhost:8080
```

Demo logins: `neha@triveni.demo` / `Demo@123` (client) and `admin@triveni.demo` / `Admin@123` (admin).

## Next phases

1. **Payments:** live Razorpay with UPI AutoPay subscriptions.
2. **Automations (n8n/Windmill):** confirmations, reminders, onboarding. Triggers are listed in `docs/SETUP.md` §10.
3. **In-app care-team chat**, replacing the WhatsApp link.
