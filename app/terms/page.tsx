import type { Metadata } from 'next';
import Link from 'next/link';
import { LegalPageShell, LegalSection } from '@/components/legal/LegalPageShell';

export const metadata: Metadata = {
  title: 'Terms of Use — Jotta',
  description: 'Terms of use for students using the Jotta campus learning and community platform.',
};

export default function TermsPage() {
  return (
    <LegalPageShell
      active="terms"
      title="Terms of Use"
      subtitle="Clear, straightforward terms for using Jotta across Nigerian university campuses."
    >
      <LegalSection heading="1. About Jotta">
        <p>
          Jotta is an independent student learning and campus community platform. Unless explicitly
          stated on a verified notice, Jotta is not officially affiliated with or endorsed by any
          university senate, management, or student union. Always cross-check critical deadlines,
          fees, and exam dates with your department&apos;s official channels.
        </p>
      </LegalSection>

      <LegalSection heading="2. Your Account, School & Level">
        <p>
          You can browse public discussions as a guest. To post, reply, vote, message classmates,
          or access your department&apos;s notes, you must sign in with Google and complete a short
          onboarding profile.
        </p>
        <p>
          To keep course notes, verified badges, and Campus Wars fair and accurate, your chosen{' '}
          <strong className="text-[var(--text-primary)]">university</strong> and{' '}
          <strong className="text-[var(--text-primary)]">academic level</strong> are locked after
          sign-up. Choose carefully before confirming.
        </p>
      </LegalSection>

      <LegalSection heading="3. Verified Badges (Course Rep & Campus Reporter)">
        <p>
          Students may apply for a <strong className="text-[var(--text-primary)]">Course Rep</strong>{' '}
          or <strong className="text-[var(--text-primary)]">Campus Reporter</strong> badge, or hold
          both when approved. Badge holders get access to specific publishing tags and must follow
          our{' '}
          <Link href="/rules" className="font-semibold text-[var(--accent-cyan)] hover:underline">
            Community Rules
          </Link>
          .
        </p>
        <p>
          Jotta admins may decline, suspend, or revoke any badge at any time for impersonation,
          inaccurate reporting, inactivity, or misuse.
        </p>
      </LegalSection>

      <LegalSection heading="4. Study Notes & Academic Integrity">
        <p>
          Course notes, diagrams, and interactive study tools on Jotta are study aids meant to
          supplement your lectures—not replace them. You remain responsible for following your
          university&apos;s examination and academic integrity policies. Do not use Jotta to share
          live exam questions, facilitate malpractice, or redistribute copyrighted textbooks without
          permission.
        </p>
      </LegalSection>

      <LegalSection heading="5. Paid Passes & Bank Transfers">
        <p>
          Optional Jotta Passes unlock extra study features for a fixed duration (such as monthly
          or semester access). There are no surprise auto-renewals on bank transfers. Because bank
          transfers are verified before activation, keep your transfer reference and receipt until
          your Pass shows active. Duplicate or verified failed charges will be reviewed for manual
          correction or refund.
        </p>
      </LegalSection>

      <LegalSection heading="6. Content You Post & Moderation">
        <p>
          You keep ownership of the posts, replies, and media you create. By posting publicly on
          Jotta, you give us permission to host, display, and format that content inside the app.
          Content that violates our rules—or draws multiple independent student reports—may be
          automatically hidden pending admin review, and accounts involved in severe or repeated
          abuse may be restricted.
        </p>
      </LegalSection>

      <LegalSection heading="7. Service Availability & Updates">
        <p>
          We work to keep Jotta fast and reliable, but occasional downtime, maintenance, or updates
          may happen. We may revise these Terms as Jotta grows; continuing to use Jotta after an
          update means you accept the revised Terms. Questions can be raised through Jotta&apos;s
          in-app reporting tools or official support channels.
        </p>
      </LegalSection>
    </LegalPageShell>
  );
}
