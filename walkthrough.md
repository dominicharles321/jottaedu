# Security Summary

This review audited Jotta's API routes, database access, media storage, chat encryption, moderation checks, browser security headers, and runtime performance.

## Issues Resolved

| Area | What Was Fixed | Verification |
| --- | --- | --- |
| Chat Message Storage | Private DM and study group messages are now encrypted at rest with authenticated AES-256-GCM (`enc:v1:...`), using a per-conversation HKDF-SHA256 derived key bound to the conversation ID. Legacy plaintext rows and opaque voice/photo markers pass through untouched. | Verified via unit tests (roundtrip, wrong-conversation isolation, tamper detection, media token passthrough). |
| Web Push Endpoint Validation | `POST /api/notifications/subscribe` and push dispatch now enforce a strict HTTPS allowlist for legitimate browser push services (`fcm.googleapis.com`, `android.googleapis.com`, `*.push.services.mozilla.com`, `*.push.apple.com`, `*.notify.windows.com`) and reject HTTP, IP literals, localhost, embedded credentials, and non-443 ports. Existing invalid endpoints are automatically pruned on dispatch. | Verified via unit tests and live unauthenticated `401` check. |
| Study Room Moderation | Creating a study group (`POST /api/yard/conversations` with `kind: "group"`) now runs the same anti-scam, no-link, and no-phone moderation checks on room titles, descriptions, and course codes as chat messages and Yard posts. | Verified via route inspection and TypeScript compilation. |
| SVG Diagram Sanitizer | `sanitizeSvgMarkup` in `DiagramViewer.tsx` now restricts `url(...)` references on `fill`, `stroke`, and `mask` (in addition to markers and `clip-path`) to same-document `#fragment` IDs only, blocking external SVG paint fetches. | Verified via code review and TypeScript compilation. |
| Browser Headers & Image Optimizer | Added `form-action 'self'` to the Content Security Policy, added `Permissions-Policy: camera=(), geolocation=(), payment=(), usb=(), microphone=(self)`, and disabled the Next.js server-side Image Optimizer (`images: { unoptimized: true }`) since photos are delivered directly from Cloudinary (`f_auto,q_auto`) and external storage CDNs. | Verified via live `curl -sI http://localhost:3000/` response headers. |
| Performance & Resilience | Added 8-second timeouts on external storage upload/read/delete calls (so slow storage providers fail over cleanly) and 5-second timeouts on email sends. Converted Web Push delivery from sequential sends to parallel batches of 10. Added `loading="lazy"` and `decoding="async"` on Yard and Home feed photos. | Verified via unit tests, build, and mobile Playwright checks (`0` console errors, `0` horizontal overflow). |

## Safeguards Verified

| Safeguard | Status |
| --- | --- |
| Route authentication | All API routes check session or admin authentication except the NextAuth handler and intentionally public media endpoints (which block private chat image and payment receipt markers). |
| Query safety | Database access uses Prisma parameterized queries throughout; no unsafe raw SQL execution or dynamic code evaluation sinks were found. |
| HTML / SVG rendering | Only KaTeX (`trust: false`) and the allowlisted SVG sanitizer use raw HTML insertion. |
| Rate limiting | Payment claim/checkout, access-code redemption, chat sends, media uploads, reports, and push subscription endpoints are rate-limited. |
| Encryption design note | Chat encryption protects stored database backups and detects tampering while preserving cross-device history and server-side anti-scam/no-link moderation. It is **not** device-only zero-knowledge end-to-end encryption. |

## Needs Follow-Up

- **Next.js 15 Upgrade**: Dependency auditing flagged advisories affecting `next@14.2.35` (including the server-side Image Optimizer API, which is now disabled via `images: { unoptimized: true }`). Upgrading to Next.js 15.5+ requires a coordinated migration (async `params`/`cookies()` and NextAuth compatibility) and should be scheduled separately.
- **Optional Dedicated Encryption Key**: Set `CHAT_ENCRYPTION_KEY` in Vercel/environment variables to separate chat encryption keys from `NEXTAUTH_SECRET` (if omitted, keys automatically derive from `NEXTAUTH_SECRET`).

---

## PoC Verification

### 1. Chat Encryption at Rest & Tamper Resistance
- Run `npx --yes tsx --test lib/coreFeatures.test.ts` and confirm `chatCrypto encrypts messages at rest with per-conversation AAD and skips media tokens` passes:
  - Plaintext `"Meet at Faculty Hall 4pm 📚"` encrypts to `enc:v1:<iv>:<tag>:<ct>` without containing readable message text.
  - Decrypting with a different conversation ID returns `"[Message could not be verified]"`.
  - Modifying the ciphertext triggers GCM authentication failure and returns `"[Message could not be verified]"`.
  - Reserved tokens (`[[voice:...]]`, `[[image:...]]`) and legacy plaintext rows pass through untouched.

### 2. Web Push Endpoint Allowlist (SSRF Guard)
- Confirm `isAllowedPushEndpoint allows legitimate push services and blocks SSRF targets` passes:
  - Accepts HTTPS URLs on trusted browser push hosts (FCM, Mozilla, Apple, Windows).
  - Rejects `http://`, `127.0.0.1`, `169.254.169.254`, `localhost`, `[::1]`, spoofed subdomains, embedded credentials, and non-443 ports.
- Confirm unauthenticated `POST /api/notifications/subscribe` returns HTTP `401`.

### 3. Study Room Metadata Moderation
- Confirmed `POST /api/yard/conversations` (`kind === 'group'`) runs `checkTextModeration` across `title`, `description`, and `courseCode` before creating a `STUDY_GROUP` row, returning HTTP `400` on disallowed links, phone numbers, or scam phrases.
- Confirmed unauthenticated `POST /api/yard/conversations` returns HTTP `401`.

### 4. Security Headers & Mobile Render Check
- `curl -sI http://localhost:3000/` confirmed:
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Strict-Transport-Security: max-age=63072000`
  - `Permissions-Policy: camera=(), geolocation=(), payment=(), usb=(), microphone=(self)`
  - `Content-Security-Policy` containing `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
- Headless mobile browser (`390x844`) verified `/` and `/?tab=yard` load with `0` errors, `0` warnings, and no horizontal overflow.
