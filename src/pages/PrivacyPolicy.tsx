/**
 * Privacy Policy — describes what the code actually does (checked 8 Dec 2026).
 *
 * LEGAL REVIEW REQUIRED before release. The open points (data controller
 * registration with NCSA, cross-border transfer basis, backup retention,
 * record-keeping duties, official privacy contact) are listed in
 * SECURITY_AND_STORE_AUDIT.md, section "Privacy". When the app's data
 * handling changes, change this page in the same commit.
 */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { COMPANY } from "@/lib/company";
import { LegalHeader } from "@/components/LegalHeader";

const LAST_UPDATED = "8 December 2026";

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3" aria-labelledby={`privacy-${n}`}>
      <h2 id={`privacy-${n}`} className="text-lg font-bold text-[#0F172A]">
        {n}. {title}
      </h2>
      <div className="space-y-3 text-[#4B5563]">{children}</div>
    </section>
  );
}

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <li>
      <strong className="text-[#111827]">{label}:</strong> {children}
    </li>
  );
}

export default function PrivacyPolicyPage() {
  const email = COMPANY.businessEmail;
  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#111827] font-sans antialiased selection:bg-[#0F172A] selection:text-white">
      <LegalHeader title="Sella Privacy" />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="space-y-3">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0F172A]">Privacy Policy</h1>
          <p className="text-sm text-[#6B7280]">Last updated: {LAST_UPDATED}</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-6 sm:p-10 shadow-xs space-y-8 text-sm leading-relaxed text-[#111827]">
          <Section n={1} title="Who we are">
            <p>
              Sella is a point-of-sale, stock and customer-credit app for shops. It is provided by{" "}
              <strong>{COMPANY.registeredName}</strong>, {COMPANY.address} ("we", "us"). This policy explains what
              information the Sella app, website and servers handle, why, who else receives it, and the choices you
              have. Questions: <a href={`mailto:${email}`} className="text-[#0F172A] font-semibold underline">{email}</a>.
            </p>
          </Section>

          <Section n={2} title="Two ways Sella can keep your shop">
            <ul className="list-disc pl-5 space-y-2">
              <Item label="On this device only">
                Your shop's records stay in the app's storage on that phone, tablet or computer. They are not sent to
                our servers and we cannot see, back up or recover them. Sella does not add its own encryption to this
                storage, so protect the device with a screen lock. Deleting the app or the account erases the data on
                that device.
              </Item>
              <Item label="Cloud account">
                Your records are stored on our servers so you can use several devices and staff accounts. The rest of
                this policy is mainly about cloud accounts.
              </Item>
            </ul>
          </Section>

          <Section n={3} title="Information we handle">
            <ul className="list-disc pl-5 space-y-2">
              <Item label="Your account">
                Your name, shop name, phone number, email address and business type, and any shop details you add
                (description, address, tax number, logo or cover image). Your 4-digit PIN is never stored as you type
                it: our server keeps only a one-way bcrypt hash, and a device-only shop keeps a salted PBKDF2 hash.
              </Item>
              <Item label="Shop records you enter">
                Products (names, prices including cost price, stock, barcodes and other details), sales and receipts,
                refunds, customers you record (names and phone numbers), debts and repayments, and receipt logo or
                stamp images you choose.
              </Item>
              <Item label="Staff">
                Each staff member's name, phone number and a hash of their PIN, and which staff member recorded each
                sale.
              </Item>
              <Item label="Subscription payments">
                Your plan, amount, payment method, status and reference numbers, the phone number used for mobile
                money, and a proof-of-payment image if you upload one.
              </Item>
              <Item label="Sign-in and security">
                Verification codes sent to your phone or email (they expire after 10 minutes), counts of wrong PIN
                attempts used to lock sign-in after 8 tries in 15 minutes, and a record of sales, payments, debts and
                refunds showing who did what and when.
              </Item>
              <Item label="Notifications">
                If you turn on notifications on a phone, the device type and a notification token from Apple or
                Google.
              </Item>
              <Item label="Marketplace orders">
                When a buyer orders from a shop's public page: the buyer's name, phone number, any email or delivery
                address they give, and the items ordered.
              </Item>
            </ul>
            <p>
              We do not collect your location, your phone's contacts, or advertising identifiers, and the app has no
              advertising or crash-reporting tools. The camera and photo library are opened only when you choose to
              attach a picture (for example a receipt logo or a proof of payment), and only that picture is used.
              Barcodes are read by a scanner device connected to your phone or computer, or, if you tap the scan
              button on the sale screen, by the camera: the picture is read on your device to find the barcode
              and is never saved or uploaded. Our public website may use
              Google Analytics (with IP anonymisation) on its
              information pages; it does not run inside the app or on your shop records.
            </p>
          </Section>

          <Section n={4} title="Your customers' information">
            <p>
              When you record a customer, a debt or a sale, you decide what is recorded and why. We store and process
              that information only to provide Sella to you. You are responsible for having a valid reason to record
              your customers' details and for telling them how you use them.
            </p>
          </Section>

          <Section n={5} title="How we use information">
            <ul className="list-disc pl-5 space-y-1">
              <li>To run Sella: sign you in, store and sync your records, and produce receipts and reports.</li>
              <li>To keep accounts safe: check PINs, lock sign-in after repeated wrong PINs, and limit staff access.</li>
              <li>To send verification codes and messages about your account and subscription.</li>
              <li>To take and confirm subscription payments.</li>
              <li>To answer support requests and to meet legal obligations.</li>
            </ul>
            <p>We do not sell your information and we do not use it for advertising.</p>
          </Section>

          <Section n={6} title="Who else receives information">
            <p>We use these service providers. Each receives only what it needs for its task:</p>
            <ul className="list-disc pl-5 space-y-2">
              <Item label="Supabase">hosts our database, sign-in system, file storage and server functions — all cloud account data.</Item>
              <Item label="Vercel">hosts the website and web app; it receives normal web request data such as IP addresses.</Item>
              <Item label="Resend">sends emails such as verification codes (your email address and the message).</Item>
              <Item label="Twilio">sends WhatsApp verification codes (your phone number and the code).</Item>
              <Item label="Paypack, MTN Mobile Money and Airtel Money">process mobile money payments (phone number, amount, reference).</Item>
              <Item label="Flutterwave">
                processes card and some mobile money payments. When you pay by card, the card details pass through
                our server over an encrypted connection, are encrypted again for Flutterwave, and are not stored or
                logged by us.
              </Item>
              <Item label="Apple and Google">deliver notifications if you turn them on, and distribute the app.</Item>
            </ul>
            <p>
              <strong className="text-[#111827]">Public marketplace.</strong> Cloud shops have a public shop page.
              Anyone can see a shop's name, owner name, business type, description, logo, cover image and address,
              and its products that are in stock and available, with their selling price and quantity. Cost prices,
              customers, debts and sales are never public.
            </p>
            <p>
              <strong className="text-[#111827]">Sharing you start.</strong> When you send a receipt by WhatsApp,
              email or another app, it is sent from your device through that app.
            </p>
            <p>We may also disclose information when the law requires it.</p>
          </Section>

          <Section n={7} title="Where information is stored">
            <p>
              Cloud data is stored by Supabase on servers that may be outside Rwanda. Device-only shops stay on your
              device.
            </p>
          </Section>

          <Section n={8} title="Security">
            <p>
              Information travels over encrypted (HTTPS) connections. Our database rules keep each business's records
              separate, so one shop cannot read or change another's, and staff accounts can read only their own
              shop's records and cannot change prices, customers or settings directly. PINs are stored only as hashes,
              and sign-in locks for 15 minutes after 8 wrong PINs. No system is completely secure; if a breach affects
              your information we will tell you and the authorities as the law requires.
            </p>
          </Section>

          <Section n={9} title="How long we keep information, and deleting your account">
            <p>We keep your records while your account is open.</p>
            <ul className="list-disc pl-5 space-y-2">
              <Item label="Delete in the app">
                Open <Link to="/settings" className="text-[#0F172A] font-semibold underline">Settings</Link>, choose
                "Delete account", type DELETE and enter your owner PIN.
              </Item>
              <Item label="If you cannot open the app">
                Use the <Link to="/delete-account" className="text-[#0F172A] font-semibold underline">account deletion page</Link>{" "}
                with your phone number and PIN, or email{" "}
                <a href={`mailto:${email}`} className="text-[#0F172A] font-semibold underline">{email}</a> from the
                email address on the account.
              </Item>
            </ul>
            <p>
              Deleting a cloud account removes, at that moment, your login, your shop's records (products, sales,
              customers, debts, payments, refunds, settings and the activity record), your staff logins, your
              subscription records and uploaded images. Copies may remain in our hosting provider's backups until
              those backups expire.
            </p>
            <p>
              Your shop's records can be part of the business records the law may require you to keep. Download the
              reports you need before deleting, because deleted records cannot be recovered.
            </p>
          </Section>

          <Section n={10} title="Your rights">
            <p>
              Under Rwanda's Law Nº 058/2021 on the protection of personal data and privacy, you can ask us to tell
              you what information we hold about you, give you a copy, correct it, delete it, or stop or limit using
              it. Most of this you can do yourself in the app. For anything else, email{" "}
              <a href={`mailto:${email}`} className="text-[#0F172A] font-semibold underline">{email}</a>. You can
              also complain to Rwanda's National Cyber Security Authority (NCSA).
            </p>
          </Section>

          <Section n={11} title="Children">
            <p>Sella is a tool for running a business. It is not meant for children and we do not knowingly collect children's information.</p>
          </Section>

          <Section n={12} title="Changes to this policy">
            <p>
              When we change this policy we update the date at the top. If a change affects how we use your
              information, we will tell you in the app before it applies.
            </p>
          </Section>
        </div>
      </main>

      <footer className="border-t border-[#E5E7EB] bg-white py-8 px-4 sm:px-6">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B7280]">
          <div>
            © {new Date().getFullYear()} {COMPANY.registeredName}
          </div>
          <div className="flex gap-4">
            <Link to="/terms" className="hover:text-[#0F172A]">Terms of Service</Link>
            <Link to="/support" className="hover:text-[#0F172A]">Support</Link>
            <Link to="/delete-account" className="hover:text-[#0F172A]">Delete account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
