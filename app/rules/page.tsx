import type { Metadata } from 'next';
import { LegalPageShell, LegalSection } from '@/components/legal/LegalPageShell';

export const metadata: Metadata = {
  title: 'Community Rules — Jotta',
  description: 'Campus community standards, badge responsibilities, and how reporting works on Jotta.',
};

export default function RulesPage() {
  return (
    <LegalPageShell
      active="rules"
      title="Community Rules"
      subtitle="Simple ground rules that keep Jotta useful, trustworthy, and safe for every student."
    >
      <LegalSection heading="1. Respect Your Classmates">
        <p>
          Banter and campus gist are welcome. Harassment, bullying, hate speech, threats, sexual
          content, and sharing someone&apos;s private phone number, address, or personal photos
          without consent (doxxing) are not allowed.
        </p>
      </LegalSection>

      <LegalSection heading="2. Keep Campus Info Honest">
        <p>
          Do not spread false memos, fake school shutdown alerts, or unverified panic. If you hold
          a <strong className="text-[var(--text-primary)]">Course Rep</strong> or{' '}
          <strong className="text-[var(--text-primary)]">Campus Reporter</strong> badge, your posts
          carry extra weight—state your source where possible, separate facts from rumors, and
          post a correction quickly if plans change.
        </p>
      </LegalSection>

      <LegalSection heading="3. No Impersonation, Scams, or Spam">
        <p>
          Do not pretend to be a Course Rep, lecturer, faculty officer, student union leader, or
          Jotta admin. No scam links, betting promotions, pyramid schemes, or repetitive flooding
          of threads and DMs.
        </p>
      </LegalSection>

      <LegalSection heading="4. Protect Study Spaces">
        <p>
          Keep academic discussions clean and helpful. Never post leaked exam papers, paid
          malpractice services, or stolen copyrighted material.
        </p>
      </LegalSection>

      <LegalSection heading="5. How Reporting Works">
        <p>
          Tap the <strong className="text-[var(--text-primary)]">flag icon</strong> on any post,
          campus notice, message, or student profile to report false info, impersonation,
          harassment, or spam.
        </p>
        <p>
          Your report stays private. When multiple independent classmates report the same item,
          Jotta automatically hides it pending admin review so bad info cannot spread unchecked.
        </p>
      </LegalSection>

      <LegalSection heading="6. Enforcement">
        <p>
          Depending on severity, admins may remove content, dismiss false reports, revoke a Course
          Rep or Reporter badge, or restrict an account from posting. Deliberately abusing the
          report button to target innocent students may also lead to action.
        </p>
      </LegalSection>
    </LegalPageShell>
  );
}
