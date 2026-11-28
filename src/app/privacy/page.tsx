import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy policy · Reserve Parking" };

const CONTACT = "sajal.sameer12345@gmail.com";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="28 November 2026">
      <p>
        Reserve Parking lets you book a parking bay at a mall before you arrive. This page explains what we collect when you
        use the site, why, and what you can ask us to do with it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Your Google account details</strong> when you sign in: your name, email address and Google account ID. We never see your Google password.</li>
        <li><strong>Booking details you enter</strong>: your name, phone number and vehicle number.</li>
        <li><strong>Your bookings</strong>: the mall, bay, date, times, amount paid, extensions, cancellations, check-in and check-out times, and any problem you report.</li>
        <li><strong>Payment records</strong> from Razorpay: payment and refund IDs, amounts and status. Your card, UPI or bank details go to Razorpay directly; we never receive or store them.</li>
        <li><strong>A sign-in cookie</strong> that keeps you signed in. We don&apos;t use advertising or tracking cookies.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To hold your bay and show your pass to the attendant at the mall, who checks your name and vehicle number against it.</li>
        <li>To take payment, refund cancellations and release bays that aren&apos;t paid for or used.</li>
        <li>To contact you about a booking, for example if your bay has to change.</li>
        <li>To prevent misuse, such as too many unpaid holds from one account.</li>
      </ul>
      <p>We don&apos;t sell your information or use it for advertising.</p>

      <h2>Who can see it</h2>
      <ul>
        <li><strong>Parking attendants</strong> at the mall you booked see your name, phone number, vehicle number and booking.</li>
        <li><strong>Service providers</strong> that run the site for us: Supabase (database and sign-in, servers in Mumbai), Vercel (website hosting), Razorpay (payments) and Google (sign-in).</li>
        <li>Authorities, when the law requires it.</li>
      </ul>

      <h2>How long we keep it</h2>
      <p>
        We keep booking and payment records for as long as we need them for accounts, refunds and disputes, and as required by
        Indian tax and accounting law. You can ask us to delete your account and the rest of your information at any time.
      </p>

      <h2>Your choices</h2>
      <p>
        You can ask for a copy of your information, ask us to correct it, or ask us to delete it, by emailing{" "}
        <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. We&apos;ll reply within 30 days.
      </p>

      <h2>Changes</h2>
      <p>If we change this policy, we&apos;ll update the date at the top of this page.</p>

      <h2>Contact</h2>
      <p>
        Reserve Parking, operated by Sajal Sameer. Email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </LegalPage>
  );
}
