'use client';

import { useEffect, useRef } from 'react';
import { AlertTriangle, Camera, X } from 'lucide-react';

interface ComposerSheetProps {
  open: boolean;
  schoolShort: string;
  level: string;
  initials: string;
  value: string;
  warning: string;
  submitting: boolean;
  freeLeft: number;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  onSnap: () => void;
  onClose: () => void;
}

export function ComposerSheet({
  open,
  schoolShort,
  level,
  initials,
  value,
  warning,
  submitting,
  freeLeft,
  onChange,
  onSubmit,
  onSnap,
  onClose,
}: ComposerSheetProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="anim-fade fixed inset-0 z-50 flex justify-center bg-black/60" onClick={onClose}>
      <form
        onSubmit={onSubmit}
        onClick={(event) => event.stopPropagation()}
        aria-label={`Post to ${schoolShort}`}
        className="anim-sheet mt-auto w-full max-w-app rounded-t-2xl border border-b-0 border-line bg-surface p-4"
      >
        <div className="mb-3 flex items-center justify-between">
          <button type="button" onClick={onClose} aria-label="Close composer" className="press -ml-2 p-2 text-fg-2">
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
          <button
            type="submit"
            disabled={submitting || !value.trim()}
            className="press h-9 rounded-full bg-neon px-5 text-sm font-bold text-neon-fg disabled:opacity-40"
          >
            {submitting ? 'Posting...' : 'Post'}
          </button>
        </div>

        <div className="flex gap-3">
          <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-neon-tint font-heading text-xs font-extrabold text-neon">
            {initials}
          </div>
          <textarea
            ref={inputRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            rows={4}
            maxLength={280}
            aria-label={`Post to ${schoolShort}`}
            placeholder={`What's happening at ${schoolShort}?`}
            className="min-h-24 w-full resize-none bg-transparent pt-2 text-[15px] text-fg placeholder:text-fg-3 focus:outline-none"
          />
        </div>

        {warning && (
          <p role="status" className="mt-2 flex items-center gap-1 text-xs font-semibold text-[#FF5364]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            {warning}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs text-fg-2">
          <button type="button" onClick={onSnap} className="press inline-flex items-center gap-1.5 rounded-full bg-neon-tint px-3 py-1.5 font-semibold text-neon">
            <Camera className="h-3.5 w-3.5" strokeWidth={2.2} /> Snap
          </button>
          <span className="tabular-nums">
            {schoolShort} · <span className="font-semibold text-violet">{level}L</span> · {freeLeft} free left · {value.length}/280
          </span>
        </div>
      </form>
    </div>
  );
}
