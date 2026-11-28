# Reserve Parking

Book a parking bay at a mall before you arrive. Customers pick a time slot and a bay, pay ₹10 per hour, and show a QR pass. The attendant checks the number plate and moves the cone. Only the operator can mark a bay empty again.

One Next.js app holds two sites:

| Site | URL | Who |
|---|---|---|
| Customer | `/` | Anyone. Sign in with Google to book; phone and vehicle number are entered at booking. |
| Operator | `/operator` | Only the Google accounts in `OPERATOR_EMAILS`. |

## Run it on your computer (no accounts needed)

Needs **Node.js 20.9+** ([nodejs.org](https://nodejs.org)).

```bash
cd ~/Desktop/Reserve_Parking
npm install
npm run dev
```

Open http://localhost:3000.

Until you add your own keys, everything runs in **local test mode**:

- **Database:** a real PostgreSQL embedded in the app, stored in `.data/`. Delete that folder to start fresh.
- **Sign-in is simulated** while the Supabase keys are blank: "Continue with Google" accepts any email.
- **Payments use a test screen** instead of Razorpay. No money moves.

### Try the whole flow

1. **Book:** open http://localhost:3000 and pick a mall, *Today*, *Now*, and a free bay. Sign in with any email (e.g. `you@gmail.com`), enter name, phone and vehicle number, then pay on the test screen. You get a pass with a QR code.
2. **Operator:** in a **private/incognito window**, go to http://localhost:3000/operator and sign in with `sajal.sameer12345@gmail.com`. Open the mall, type the booking code from the pass (e.g. `RP-7K3Q9`), and click **Plate matches, check in**.
3. **Free the bay:** tap the bay on the map, tick "I've checked … the bay is empty", and click **Mark bay empty**.
4. **Also try:** *Add time* and *Someone is in my bay* on the pass, and moving a booking or closing a bay as the operator.

Run the automated tests (16 checks of the booking rules, including 5 people grabbing the same bay at once):

```bash
npm test
```

## Business rules

All of these live in `src/lib/config.ts`:

| Rule | Value |
|---|---|
| Price | ₹10/hour (per mall, editable in Operator → Settings) |
| Start times | every 30 min, or "Now" |
| Book ahead | up to 7 days |
| Unpaid hold | released after 10 min |
| No-show | bay released 10 min after start if the operator hasn't checked the car in |
| Early check-in | from 15 min before start |
| Gap between bookings on a bay | 10 min |
| Cancel | until checked in. Charge 25% if more than 1 h before start, 50% within the last hour, 100% (no refund) after start |
| Limits per customer | 1 unpaid hold, 3 upcoming bookings |
| Add time | +1 to 4 h, paid separately; refused if someone booked the bay right after |

The database itself guarantees a bay can never have two overlapping bookings (`bookings_no_overlap` in `db/migrations/0001_init.sql`).

## Connecting real services (later)

Copy the values into `.env.local` (see `.env.example`), then restart `npm run dev`.

### 1. Supabase: database and Google sign-in

1. **Create the project.** Go to [supabase.com](https://supabase.com), click *New project*, and pick region *Mumbai (ap-south-1)*.
2. **Database connection.** In *Connect* → *ORMs/Connection string* → *Transaction pooler*, copy the URI into `DATABASE_URL`, with your DB password filled in.
3. **Create the tables:**
   ```bash
   npm run db:migrate
   ```
4. **API keys.** In *Project Settings → API*, copy the *Project URL* into `NEXT_PUBLIC_SUPABASE_URL` and the *anon / publishable* key into `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
5. **Google sign-in.**
   - In Google Cloud Console → *APIs & Services → Credentials*, create an *OAuth client ID* (type: Web application).
   - Under *Authorized redirect URIs*, add `https://<your-project>.supabase.co/auth/v1/callback`.
   - In Supabase → *Authentication → Sign In / Providers → Google*, enable it and paste the client ID and secret.
   - In Supabase → *Authentication → URL Configuration*, add `http://localhost:3000/**` (and your live domain later) to *Redirect URLs*.
6. **Google test users.** While the Google login screen is in "Testing", add every Gmail that should be able to sign in under Google Auth Platform → *Audience → Test users* (or publish the app).
7. **Operator access.** Gmail addresses in `OPERATOR_EMAILS` (comma-separated) can open `/operator`.

Once the Supabase keys are set, the simulated sign-in turns off automatically.

### 2. Razorpay: payments (test mode)

1. **Get the keys.** Sign up at [razorpay.com](https://razorpay.com) and switch the dashboard to **Test mode**.
2. **Add them to `.env.local`.** In *Account & Settings → API Keys*, generate keys and put them in `RAZORPAY_KEY_ID` (`rzp_test_…`) and `RAZORPAY_KEY_SECRET`.
3. **Test payments.** Razorpay's checkout now opens instead of the test screen. Use Razorpay's test UPI ID / test cards from their docs.
4. **Webhook (after deploy).** This is a backup that confirms payments even if the customer closes the tab.
   - In *Webhooks*, add `https://<your-site>/api/payments/webhook` with events `payment.captured` and `order.paid`.
   - Put the secret in `RAZORPAY_WEBHOOK_SECRET`.

Cancellations refund automatically through Razorpay. Any refund that fails shows under **Refunds to send** on the operator board.

### 3. Background clean-up (after deploy)

The app releases expired holds and no-shows whenever someone uses it. To also do it when nobody is on the site, call `GET /api/cron/sweep` every minute with header `Authorization: Bearer <CRON_SECRET>`, using a free cron service or Supabase `pg_cron`.

## Project layout

```
db/migrations/0001_init.sql   tables + the no-double-booking constraint
db/seed.sql                   demo malls (Gardens Galleria, DLF Mall of India): edit or remove
src/lib/parking.ts            all booking, payment and operator logic
src/lib/config.ts             business rules
src/lib/db.ts                 Postgres (Supabase) or embedded local Postgres
src/lib/auth.ts               Supabase sign-in, simulated sign-in, operator check
src/lib/razorpay.ts           Razorpay orders, signature checks, refunds
src/app/api/**                JSON API used by both sites
src/app/page.tsx              customer: places list
src/app/m/[slug]/page.tsx     customer: pick time + bay, enter details
src/app/b/[id]/page.tsx       customer: pass with QR, add time, cancel, report a problem
src/app/operator/**           operator: places, live bay board, QR check-in, vacate, issues
src/components/ParkingMap.tsx the top-down bay map used by both sites
tests/booking-flow.test.ts    rule tests (npm test)
```

The demo malls' map pins and arrival notes are placeholders. Update them in Operator → Settings before real use.

## Design

**Landing page (`/`)** is a static page built with [Taste Skill](https://github.com/Leonxlnx/taste-skill) 2.5.1 (MIT): `public/index.html` with its kit in `public/assets/`, served at `/` by a rewrite in `next.config.ts`. It passed the skill's finish gate (two waivers: Google Fonts blocked on the build machine, and the hero h1 line test padded to 34 characters). Its deal: palette blue-black-cornflower, type Urbanist + DM Mono, triptych hero, nav-centre, footer-dark, close-type, tonal buttons, arc mark, grain-gradient effect in the hero, word-highlight moment. The app screens use the same palette, fonts, radius and mark (`src/app/globals.css`). To re-check the landing after editing it, run the gate from `public/` with the skill in `.claude/skills/design-taste-frontend`.

Earlier pass:

The interface was reworked with [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0. The skill is installed in `.claude/skills/unslop`, and the direction (palette, type, moments, signature) is written at the top of `src/app/globals.css`.
