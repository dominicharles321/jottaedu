'use client';

import { useEffect, useState } from 'react';
import {
  Bell,
  BellRing,
  BookOpen,
  CheckCheck,
  CreditCard,
  LoaderCircle,
  Megaphone,
  MessageCircle,
  MessageSquare,
  X,
  Zap,
} from 'lucide-react';

export interface NotificationItem {
  id: string;
  category: 'academic' | 'yard';
  kind?: 'dm' | 'reply' | 'notice' | 'blitz' | 'payment';
  title: string;
  body: string;
  time: string;
  read: boolean;
  targetTab?: 'home' | 'yard' | 'blitz' | 'courses' | 'pass';
  targetPostId?: string;
}

interface NotificationsDrawerProps {
  open: boolean;
  items: NotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectNotification: (item: NotificationItem) => void;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function NotificationsDrawer({
  open,
  items,
  onClose,
  onMarkAllRead,
  onSelectNotification,
}: NotificationsDrawerProps) {
  const [filter, setFilter] = useState<'all' | 'academic' | 'yard'>('all');
  const [pushState, setPushState] = useState<{
    loaded: boolean;
    supported: boolean;
    configured: boolean;
    subscribed: boolean;
    publicKey: string | null;
    permission: NotificationPermission | 'unknown';
    busy: boolean;
    note: string;
  }>({
    loaded: false,
    supported: false,
    configured: false,
    subscribed: false,
    publicKey: null,
    permission: 'unknown',
    busy: false,
    note: '',
  });

  useEffect(() => {
    if (!open) return;
    const supported =
      typeof window !== 'undefined' &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window;

    if (!supported) {
      setPushState((prev) => ({ ...prev, loaded: true, supported: false }));
      return;
    }

    let active = true;
    const syncState = async () => {
      try {
        let currentEndpoint = '';
        try {
          const existingReg = await navigator.serviceWorker.getRegistration('/sw.js');
          const existingSub = existingReg ? await existingReg.pushManager.getSubscription() : null;
          currentEndpoint = existingSub?.endpoint ?? '';
        } catch {
          // ignore registration check errors
        }

        const qs = currentEndpoint ? `?endpoint=${encodeURIComponent(currentEndpoint)}` : '';
        const res = await fetch(`/api/notifications/subscribe${qs}`, { cache: 'no-store' });
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          configured?: boolean;
          pushConfigured?: boolean;
          publicKey?: string | null;
          subscribed?: boolean;
        };
        if (!active) return;
        const permission = Notification.permission;
        const configured = Boolean(data.configured ?? data.pushConfigured);
        const subscribed = Boolean(data.subscribed && currentEndpoint);
        setPushState((prev) => ({
          ...prev,
          loaded: true,
          supported: true,
          configured,
          publicKey: data.publicKey ?? null,
          subscribed,
          permission,
          note:
            prev.note ||
            (permission === 'denied'
              ? 'Browser notifications are blocked in site settings.'
              : ''),
        }));
      } catch {
        if (active) {
          setPushState((prev) => ({ ...prev, loaded: true, supported: true }));
        }
      }
    };

    void syncState();

    return () => {
      active = false;
    };
  }, [open]);

  const togglePushAlerts = async () => {
    if (!pushState.supported || !pushState.configured || !pushState.publicKey || pushState.busy) {
      return;
    }
    setPushState((prev) => ({ ...prev, busy: true, note: '' }));
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (pushState.subscribed) {
        if (existing) {
          const endpoint = existing.endpoint;
          await existing.unsubscribe();
          await fetch('/api/notifications/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          });
        }
        setPushState((prev) => ({
          ...prev,
          subscribed: false,
          busy: false,
          note: 'Push alerts turned off on this device.',
        }));
        return;
      }

      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushState((prev) => ({
          ...prev,
          permission,
          busy: false,
          note: 'Browser blocked notifications. Enable notifications in site settings.',
        }));
        return;
      }

      const subscription =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(pushState.publicKey) as unknown as BufferSource,
        }));

      const res = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(err?.error || 'Could not enable push alerts.');
      }

      setPushState((prev) => ({
        ...prev,
        permission: 'granted',
        subscribed: true,
        busy: false,
        note: 'Push alerts enabled for DMs, exam pins & transfers.',
      }));
    } catch (cause) {
      setPushState((prev) => ({
        ...prev,
        busy: false,
        note: cause instanceof Error ? cause.message : 'Could not update push alerts.',
      }));
    }
  };

  if (!open) return null;

  const filtered =
    filter === 'all' ? items : items.filter((item) => item.category === filter);
  const unreadCount = items.filter((item) => !item.read).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65"
      role="dialog"
      aria-modal="true"
      aria-label="Notifications"
      onClick={onClose}
    >
      <div
        className="jotta-slide-up flex max-h-[82vh] w-full max-w-[430px] flex-col rounded-t-[22px] border-x border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] pb-[env(safe-area-inset-bottom)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-[var(--border-hairline)]" />

        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 pb-3 pt-2.5">
          <div>
            <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
              Notifications
            </h2>
            <p className="text-[11px] tabular-nums text-[var(--text-secondary)]">
              {unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-3 text-[11px] font-bold text-[var(--accent-cyan)]"
              >
                <CheckCheck className="h-3.5 w-3.5" strokeWidth={2.2} />
                Mark all read
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
            >
              <X className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Filter pills */}
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-4 py-2.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'academic', label: 'Academic' },
              { id: 'yard', label: 'The Yard' },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] rounded-full px-3.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'bg-[var(--bg-surface-sub)] text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {pushState.supported && pushState.configured ? (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[var(--text-primary)]">
                {pushState.subscribed ? 'Push alerts active' : 'Get instant phone/browser alerts'}
              </p>
              {pushState.note && (
                <p className="text-[10.5px] text-[var(--text-secondary)]">{pushState.note}</p>
              )}
            </div>
            <button
              type="button"
              disabled={pushState.busy}
              onClick={() => void togglePushAlerts()}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[11px] font-bold disabled:opacity-50 ${
                pushState.subscribed
                  ? 'border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  : 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
              }`}
            >
              {pushState.busy ? (
                <LoaderCircle className="h-3 w-3 animate-spin" />
              ) : (
                <BellRing className="h-3 w-3" />
              )}
              {pushState.subscribed ? 'Turn off' : 'Enable'}
            </button>
          </div>
        ) : (
          pushState.loaded &&
          pushState.supported && (
            <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-2">
              <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Browser push alerts are not enabled on this server yet.
              </p>
            </div>
          )
        )}

        {/* Notification list */}
        <div className="flex-1 divide-y divide-[var(--border-hairline)] overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <Bell className="h-7 w-7 text-[var(--text-muted)]" strokeWidth={1.8} />
              <p className="mt-2 font-heading text-sm font-bold text-[var(--text-primary)]">
                No notifications yet
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Campus alerts, study updates, and Yard replies will appear here.
              </p>
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNotification(item)}
                className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface-sub)]"
              >
                <span
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    item.category === 'academic'
                      ? 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                      : 'bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]'
                  }`}
                >
                  {item.kind === 'blitz' ? (
                    <Zap className="h-4 w-4" strokeWidth={2.2} />
                  ) : item.kind === 'payment' ? (
                    <CreditCard className="h-4 w-4" strokeWidth={2} />
                  ) : item.kind === 'notice' ? (
                    <Megaphone className="h-4 w-4" strokeWidth={2} />
                  ) : item.kind === 'reply' ? (
                    <MessageCircle className="h-4 w-4" strokeWidth={2} />
                  ) : item.category === 'academic' ? (
                    item.title.toLowerCase().includes('fact') ? (
                      <Zap className="h-4 w-4" strokeWidth={2.2} />
                    ) : (
                      <BookOpen className="h-4 w-4" strokeWidth={2} />
                    )
                  ) : (
                    <MessageSquare className="h-4 w-4" strokeWidth={2} />
                  )}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-bold leading-snug text-[var(--text-primary)]">
                      {item.title}
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[11px] tabular-nums text-[var(--text-muted)]">
                        {item.time}
                      </span>
                      {!item.read && (
                        <span
                          className="h-2 w-2 rounded-full bg-[var(--accent-cyan)]"
                          aria-label="Unread"
                        />
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {item.body}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
