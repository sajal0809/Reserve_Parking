import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { RULES } from "@/lib/config";

export const metadata: Metadata = { title: "Terms of service · Reserve Parking" };

const CONTACT = "sajal.sameer12345@gmail.com";

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="28 November 2026">
      <p>
        These terms apply when you book a parking bay through Reserve Parking. By making a booking you agree to them. Reserve
        Parking is operated by Sajal Sameer.
      </p>

      <h2>What you&apos;re booking</h2>
      <p>
        A booking holds one specific bay in our reserved section of a mall&apos;s car park for the hours you choose. Our
        attendant keeps the bay free with a cone and lets you in when you show your pass. Our fee is charged per hour and is{" "}
        <strong>on top of the mall&apos;s own parking charge</strong>, which you pay to the mall as usual. The mall&apos;s own
        parking rules also apply while you&apos;re there.
      </p>

      <h2>Booking and payment</h2>
      <ul>
        <li>You need to sign in with Google and give your name, phone number and vehicle number. The vehicle you arrive in must match the booking.</li>
        <li>Payment is taken online through Razorpay. Your bay is held for {RULES.paymentHoldMin} minutes while you pay; if payment isn&apos;t completed in that time, the bay is released.</li>
        <li>You can book up to {RULES.bookAheadDays} days ahead.</li>
      </ul>

      <h2>Arriving, and if you&apos;re late</h2>
      <ul>
        <li>The attendant can check you in from {RULES.earlyCheckInMin} minutes before your start time.</li>
        <li>If you haven&apos;t arrived {RULES.noShowGraceMin} minutes after your start time, the booking ends and the bay is released for others. A missed booking is not refunded.</li>
      </ul>

      <h2>Extending your stay</h2>
      <p>
        You can add hours while your booking is active if the bay is free afterwards. Extra hours are paid separately; if an
        extension isn&apos;t paid within {RULES.paymentHoldMin} minutes, your booking goes back to its original end time.
        Please leave the bay by the end of your booking so the next customer can use it.
      </p>

      <h2>Cancelling</h2>
      <p>You can cancel any time before the attendant checks you in. We keep part of what you paid:</p>
      <ul>
        <li>More than {RULES.lateCancelWindowMin / 60} hour before the start time: {RULES.earlyCancelFeePercent}% is kept, the rest is refunded.</li>
        <li>Within the last hour before the start time: {RULES.lateCancelFeePercent}% is kept, the rest is refunded.</li>
        <li>After the start time: nothing is refunded. Cancelling then just frees the bay for someone else.</li>
      </ul>
      <p>
        Refunds go back to the way you paid, through Razorpay. Banks usually take a few working days to show them. If we
        can&apos;t provide your bay, for example because it&apos;s blocked, we&apos;ll move you to another bay or refund you in full.
      </p>

      <h2>Your vehicle</h2>
      <p>
        We reserve the space; we don&apos;t look after your vehicle or what&apos;s in it. As far as the law allows, we
        aren&apos;t responsible for loss, theft or damage in the car park. Questions about the car park itself go to the mall.
      </p>

      <h2>Our liability</h2>
      <p>
        If something goes wrong with a booking because of us, the most we&apos;ll pay is the amount you paid for that booking.
      </p>

      <h2>Misuse</h2>
      <p>We may cancel bookings or close accounts that are used to block bays without paying, or that give false details.</p>

      <h2>Changes and law</h2>
      <p>
        We may update these terms; the version on this page when you book is the one that applies to that booking. These
        terms are governed by the laws of India.
      </p>

      <h2>Contact</h2>
      <p>
        Questions or problems with a booking: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. See also our{" "}
        <a href="/privacy">privacy policy</a>.
      </p>
    </LegalPage>
  );
}
