'use client';

import { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';

export function PWASupport() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    if ('serviceWorker' in navigator && window.isSecureContext) {
      void navigator.serviceWorker.register('/sw.js').catch(() => null);
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-[65] flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/40 bg-[#1f1606]/95 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" strokeWidth={2.2} aria-hidden="true" />
      <span>You&apos;re offline — reconnecting when data returns</span>
    </div>
  );
}
