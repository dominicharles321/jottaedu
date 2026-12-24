import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { isAllowedPushEndpoint } from '@/lib/security';
import {
  isWebPushConfigured,
  sendWebPushNotification,
  type WebPushSubscriptionRecord,
} from '@/lib/webPush';

export const NOTIF_INBOX_PREFIX = 'notif_inbox:';
export const PUSH_SUBS_PREFIX = 'push_subs:';

export interface PersistentInboxItem {
  id: string;
  category: 'academic' | 'yard';
  kind: 'payment' | 'dm' | 'notice';
  title: string;
  body: string;
  createdAt: string;
  targetTab: 'home' | 'yard' | 'blitz' | 'courses' | 'pass';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function appendUserInboxNotification(
  userId: string,
  item: PersistentInboxItem
): Promise<void> {
  const key = `${NOTIF_INBOX_PREFIX}${userId}`;
  try {
    const existing = await db.systemSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    const rawExisting = existing?.value as unknown as { items?: unknown } | null;
    const current = Array.isArray(rawExisting?.items)
      ? (rawExisting.items as PersistentInboxItem[])
      : [];
    const next = [item, ...current.filter((x) => x.id !== item.id)].slice(0, 25);
    await db.systemSetting.upsert({
      where: { key },
      create: { key, value: { items: next } as unknown as Prisma.InputJsonValue },
      update: { value: { items: next } as unknown as Prisma.InputJsonValue },
    });
  } catch (err) {
    console.warn('Inbox alert persist skipped:', err);
  }
}

export async function readUserInboxNotifications(
  userId: string
): Promise<PersistentInboxItem[]> {
  try {
    const row = await db.systemSetting.findUnique({
      where: { key: `${NOTIF_INBOX_PREFIX}${userId}` },
      select: { value: true },
    });
    const raw = (row?.value as { items?: unknown } | null)?.items;
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (item): item is PersistentInboxItem =>
        Boolean(item && typeof item === 'object' && typeof (item as PersistentInboxItem).id === 'string')
    );
  } catch {
    return [];
  }
}

export interface DeliveryDiagnostics {
  pushConfigured: boolean;
  publicKeyPresent: boolean;
  privateKeyPresent: boolean;
  emailConfigured: boolean;
  emailProvider: 'resend' | 'webhook' | 'none';
  emailFrom: string;
  usesResendSandbox: boolean;
}

export function getDeliveryDiagnostics(): DeliveryDiagnostics {
  const pub = Boolean(process.env.VAPID_PUBLIC_KEY?.trim());
  const priv = Boolean(process.env.VAPID_PRIVATE_KEY?.trim());
  const resendKey = Boolean(process.env.RESEND_API_KEY?.trim());
  const webhookUrl = Boolean(process.env.EMAIL_WEBHOOK_URL?.trim());
  const emailFrom = process.env.EMAIL_FROM?.trim() || 'Jotta Campus <onboarding@resend.dev>';
  const emailProvider: DeliveryDiagnostics['emailProvider'] = resendKey
    ? 'resend'
    : webhookUrl
      ? 'webhook'
      : 'none';

  return {
    pushConfigured: pub && priv,
    publicKeyPresent: pub,
    privateKeyPresent: priv,
    emailConfigured: resendKey || webhookUrl,
    emailProvider,
    emailFrom,
    usesResendSandbox: emailProvider === 'resend' && emailFrom.toLowerCase().includes('onboarding@resend.dev'),
  };
}

export async function awaitNotificationSafely(
  task: Promise<unknown>,
  timeoutMs = 2500
): Promise<void> {
  try {
    await Promise.race([
      task,
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        if (typeof (timer as { unref?: () => void }).unref === 'function') {
          (timer as { unref: () => void }).unref();
        }
      }),
    ]);
  } catch (err) {
    console.warn('Notification dispatch error:', err);
  }
}

export interface EmailSendResult {
  ok: boolean;
  status: number;
  error?: string;
  provider: 'resend' | 'webhook' | 'none';
}

export async function sendEmailNotificationDetailed(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<EmailSendResult> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
  const from = process.env.EMAIL_FROM?.trim() || 'Jotta Campus <onboarding@resend.dev>';

  try {
    if (resendKey) {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [params.to],
          subject: params.subject,
          text: params.text,
          html: `<div style="font-family:sans-serif;line-height:1.6;color:#0F172A"><h2>${escapeHtml(
            params.subject
          )}</h2><p>${escapeHtml(params.text)}</p><p style="color:#64748B;font-size:12px">— Jotta Academic</p></div>`,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const errBody = (await res.text().catch(() => '')).trim().slice(0, 240);
        console.warn(`Resend email failed (HTTP ${res.status}):`, errBody);
        return {
          ok: false,
          status: res.status,
          error: errBody || `Resend returned HTTP ${res.status}.`,
          provider: 'resend',
        };
      }
      return { ok: true, status: res.status, provider: 'resend' };
    }

    if (webhookUrl) {
      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, ...params }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const errBody = (await res.text().catch(() => '')).trim().slice(0, 240);
        console.warn(`Email webhook failed (HTTP ${res.status}):`, errBody);
        return {
          ok: false,
          status: res.status,
          error: errBody || `Webhook returned HTTP ${res.status}.`,
          provider: 'webhook',
        };
      }
      return { ok: true, status: res.status, provider: 'webhook' };
    }

    return {
      ok: false,
      status: 0,
      error: 'No email provider configured (set RESEND_API_KEY or EMAIL_WEBHOOK_URL).',
      provider: 'none',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Email request failed.';
    console.warn('Email dispatch failed:', msg);
    return {
      ok: false,
      status: 0,
      error: msg,
      provider: resendKey ? 'resend' : webhookUrl ? 'webhook' : 'none',
    };
  }
}

export async function sendEmailNotification(params: {
  to: string;
  subject: string;
  text: string;
}): Promise<boolean> {
  const result = await sendEmailNotificationDetailed(params);
  return result.ok;
}

export interface PushDispatchSummary {
  configured: boolean;
  devicesFound: number;
  sent: number;
  failed: number;
  pruned: number;
  lastError?: string;
}

export async function pushNotifyUsers(
  userIds: string[],
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<PushDispatchSummary> {
  if (!isWebPushConfigured()) {
    return { configured: false, devicesFound: 0, sent: 0, failed: 0, pruned: 0 };
  }
  if (userIds.length === 0) {
    return { configured: true, devicesFound: 0, sent: 0, failed: 0, pruned: 0 };
  }

  const keys = userIds.map((id) => `${PUSH_SUBS_PREFIX}${id}`);
  let sent = 0;
  let failed = 0;
  let pruned = 0;
  let lastError: string | undefined;

  try {
    const rows = await db.systemSetting.findMany({
      where: { key: { in: keys } },
      select: { key: true, value: true },
    });

    const BATCH_SIZE = 10;
    const tasks: Array<{ rowKey: string; sub: WebPushSubscriptionRecord }> = [];
    const aliveByKey = new Map<string, WebPushSubscriptionRecord[]>();
    const prunedKeys = new Set<string>();

    for (const row of rows) {
      const rawVal = row.value as unknown as { subs?: unknown } | null;
      const subs = Array.isArray(rawVal?.subs)
        ? (rawVal.subs as WebPushSubscriptionRecord[])
        : [];
      if (subs.length === 0) continue;
      aliveByKey.set(row.key, []);
      for (const sub of subs) {
        if (!sub?.endpoint || !isAllowedPushEndpoint(sub.endpoint)) {
          prunedKeys.add(row.key);
          pruned += 1;
          continue;
        }
        tasks.push({ rowKey: row.key, sub });
      }
    }

    for (let i = 0; i < tasks.length; i += BATCH_SIZE) {
      const chunk = tasks.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        chunk.map((item) => sendWebPushNotification(item.sub, payload))
      );
      for (let j = 0; j < chunk.length; j++) {
        const { rowKey, sub } = chunk[j];
        const result = results[j];
        if (result.status === 'fulfilled' && result.value.ok) {
          sent += 1;
          aliveByKey.get(rowKey)?.push(sub);
        } else if (
          result.status === 'fulfilled' &&
          (result.value.status === 404 || result.value.status === 410)
        ) {
          prunedKeys.add(rowKey);
          pruned += 1;
        } else {
          failed += 1;
          const errMsg =
            result.status === 'fulfilled'
              ? result.value.error || `HTTP ${result.value.status}`
              : result.reason instanceof Error
                ? result.reason.message
                : 'Push send error';
          lastError = errMsg;
          console.warn('Web Push send failed:', errMsg);
          aliveByKey.get(rowKey)?.push(sub);
        }
      }
    }

    if (prunedKeys.size > 0) {
      await Promise.allSettled(
        Array.from(prunedKeys).map((key) =>
          db.systemSetting.update({
            where: { key },
            data: { value: { subs: aliveByKey.get(key) ?? [] } as unknown as Prisma.InputJsonValue },
          })
        )
      );
    }

    return {
      configured: true,
      devicesFound: tasks.length,
      sent,
      failed,
      pruned,
      lastError,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Web Push dispatch skipped';
    console.warn('Web Push dispatch skipped:', msg);
    return {
      configured: true,
      devicesFound: 0,
      sent,
      failed,
      pruned,
      lastError: msg,
    };
  }
}

export async function notifyPaymentReview(params: {
  userId: string;
  email: string;
  plan: string;
  action: 'APPROVE' | 'REJECT';
  rejectionReason?: string;
}): Promise<void> {
  const approved = params.action === 'APPROVE';
  const title = approved
    ? 'Semester Pass activated!'
    : 'Bank transfer review update';
  const body = approved
    ? `Your ${params.plan} Jotta Pass is now active. All courses, voice narration, and quizzes are unlocked.`
    : `Your bank transfer was declined: ${params.rejectionReason || 'Verification details did not match'}.`;

  await Promise.allSettled([
    appendUserInboxNotification(params.userId, {
      id: `payment:${params.action}:${Date.now()}`,
      category: 'academic',
      kind: 'payment',
      title,
      body,
      createdAt: new Date().toISOString(),
      targetTab: approved ? 'courses' : 'home',
    }),
    sendEmailNotification({ to: params.email, subject: `Jotta: ${title}`, text: body }),
    pushNotifyUsers([params.userId], { title, body, url: '/?tab=pass', tag: 'jotta-payment' }),
  ]);
}

export async function notifyClassmateDm(params: {
  recipientUserIds: string[];
  senderName: string;
  preview: string;
  conversationId?: string;
}): Promise<void> {
  if (params.recipientUserIds.length === 0) return;

  let activeRecipients = params.recipientUserIds;
  if (params.conversationId) {
    const convId = params.conversationId;
    const muteChecks = await Promise.all(
      activeRecipients.map(async (uid) => {
        try {
          const row = await db.systemSetting.findUnique({
            where: { key: `chat_muted:${uid}` },
            select: { value: true },
          });
          const ids =
            row?.value && typeof row.value === 'object' && !Array.isArray(row.value)
              ? (row.value as Record<string, unknown>).ids
              : null;
          return Array.isArray(ids) && ids.includes(convId) ? null : uid;
        } catch {
          return uid;
        }
      })
    );
    activeRecipients = muteChecks.filter((id): id is string => Boolean(id));
  }

  if (activeRecipients.length === 0) return;

  const title = `@${params.senderName} sent you a message`;
  const body = params.preview.slice(0, 120);

  await Promise.allSettled([
    pushNotifyUsers(activeRecipients, {
      title,
      body,
      url: '/?tab=yard',
      tag: 'jotta-dm',
    }),
  ]);
}

export async function notifyPinnedAcademicNotice(params: {
  schoolShort: string;
  category: string;
  title: string;
  summary: string;
}): Promise<void> {
  if (params.category !== 'EXAM' && params.category !== 'DEADLINE') return;
  try {
    const profiles = await db.profile.findMany({
      where:
        params.schoolShort !== 'ALL'
          ? { school: { shortName: params.schoolShort } }
          : undefined,
      select: {
        userId: true,
        user: { select: { email: true } },
      },
      take: 150,
    });
    if (profiles.length === 0) return;

    const userIds = profiles.map((p) => p.userId);
    const title = `[${params.category}] ${params.title}`;
    const body = params.summary.slice(0, 180);

    await Promise.allSettled([
      pushNotifyUsers(userIds, { title, body, url: '/?tab=home', tag: 'jotta-notice' }),
      // Email up to 25 recent active recipients if email provider is configured
      ...(process.env.RESEND_API_KEY || process.env.EMAIL_WEBHOOK_URL
        ? profiles.slice(0, 25).map((p) =>
            p.user?.email
              ? sendEmailNotification({ to: p.user.email, subject: `Jotta Notice: ${title}`, text: body })
              : Promise.resolve(false)
          )
        : []),
    ]);
  } catch (err) {
    console.warn('Pinned notice broadcast skipped:', err);
  }
}
