'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'menuitem' | 'row';
  onAction?: () => void;
}

export function PWAInstallButton({ variant = 'row', onAction }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const showButton = isInstallable || isIOS;
  if (!showButton) return null;

  const handleClick = () => {
    if (isInstallable) {
      onAction?.();
      void install();
      return;
    }
    if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const label = isInstallable ? 'Install Jotta App' : 'Add Jotta to Home Screen';

  const buttonClass =
    variant === 'menuitem'
      ? 'flex min-h-[40px] w-full items-center gap-2 px-3.5 text-left text-[12.5px] font-semibold text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan-tint)]'
      : 'flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-[var(--accent-cyan)] hover:bg-[var(--accent-cyan-tint)]';

  return (
    <>
      <button
        type="button"
        role={variant === 'menuitem' ? 'menuitem' : undefined}
        onClick={handleClick}
        className={buttonClass}
      >
        {isIOS && !isInstallable ? (
          <Share className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />
        )}
        <span>{label}</span>
      </button>

      {showIOSGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="jotta-slide-up w-full max-w-[380px] rounded-t-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] sm:rounded-[22px]"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="ios-install-title" className="font-heading text-base font-extrabold">
                  Install Jotta on iPhone / iPad
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
                >
                  <X className="h-4 w-4" strokeWidth={2.2} />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                <li>
                  1. Tap the <strong className="text-[var(--text-primary)]">Share</strong> button in
                  Safari&apos;s toolbar.
                </li>
                <li>
                  2. Scroll down and tap{' '}
                  <strong className="text-[var(--text-primary)]">Add to Home Screen</strong>.
                </li>
                <li>
                  3. Tap <strong className="text-[var(--text-primary)]">Add</strong> to launch Jotta
                  full-screen like an app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => {
                  setShowIOSGuide(false);
                  onAction?.();
                }}
                className="jotta-btn-cyan mt-5 min-h-[44px] w-full rounded-xl font-heading text-sm font-extrabold"
              >
                Got it
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
