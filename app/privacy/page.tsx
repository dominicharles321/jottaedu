import type { Metadata } from 'next';
import { LegalPageShell, LegalSection } from '@/components/legal/LegalPageShell';

export const metadata: Metadata = {
  title: 'Privacy Policy — Jotta',
  description: 'How Jotta collects, uses, protects, and lets you control your student data.',
};

export default function PrivacyPage() {
  return (
    <LegalPageShell
      active="privacy"
      title="Privacy Policy"
      subtitle="What Jotta collects, why we need it, and what we never expose to other students."
    >
      <LegalSection heading="1. Information We Collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-[var(--text-primary)]">Google sign-in details:</strong> your
            account name, email address, and profile image URL provided when you sign in with
            Google.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">Student profile:</strong> your chosen
            nickname, bio, university, department, academic level, and optional uploaded avatar.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">Activity &amp; community content:</strong>{' '}
            posts, replies, polls, votes, campus updates, photos, badge applications, moderation
            reports, study progress, XP, and streaks.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">Private messages:</strong> direct
            messages, shared photos, and voice notes you send in The Yard.
          </li>
          <li>
            <strong className="text-[var(--text-primary)]">Optional notifications:</strong> device
            push subscription details only if you choose to enable campus alerts.
          </li>
        </ul>
      </LegalSection>

      <LegalSection heading="2. How We Use Your Information">
        <p>We use your information to:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Scope your course notes strictly to your department and academic level.</li>
          <li>Show relevant campus notices, polls, and Campus Wars rankings.</li>
          <li>Deliver private messages, streaks, XP rewards, and Pass activations.</li>
          <li>Review badge applications and keep the community safe from spam and abuse.</li>
          <li>Send optional push or email notifications related to your account or campus.</li>
        </ul>
      </LegalSection>

      <LegalSection heading="3. What Stays Private">
        <p>
          Your <strong className="text-[var(--text-primary)]">email address</strong> is never shown
          publicly on your profile, posts, or to other students. When you submit a report against a
          post, notice, message, or account, your identity is kept private from the person you
          reported.
        </p>
        <p>
          Direct messages in The Yard are protected in transit over HTTPS and encrypted at rest on
          our servers.
        </p>
      </LegalSection>

      <LegalSection heading="4. Third-Party Services">
        <p>
          Jotta relies on trusted infrastructure providers to operate—including Google for sign-in,
          cloud hosting and database providers, media storage, transactional email delivery, and
          optional AI study features when you request explanations or assignment coaching. We do
          not sell your personal data to advertisers or data brokers.
        </p>
      </LegalSection>

      <LegalSection heading="5. Cookies &amp; Device Storage">
        <p>
          Jotta uses essential session cookies to keep you signed in securely, plus local browser
          storage for preferences like your theme (Midnight or Daylight) and fast loading of
          recent campus feeds.
        </p>
      </LegalSection>

      <LegalSection heading="6. Your Rights &amp; Data Requests">
        <p>
          In line with the Nigeria Data Protection Act (NDPA), you may update your profile details
          anytime inside your profile sheet (except your locked school and academic level), opt out
          of push notifications, or request access to or deletion of your account data through
          Jotta&apos;s official support channels.
        </p>
      </LegalSection>
    </LegalPageShell>
  );
}
