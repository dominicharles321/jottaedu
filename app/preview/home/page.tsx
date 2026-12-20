'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Maximize2, X } from 'lucide-react';

type ViewMode = 'compare' | 'a' | 'b';

const VARIATIONS = [
  {
    id: 'a' as const,
    name: 'Variation A — Streamline Pulse',
    subtitle: 'X / Threads continuous edge-to-edge stream',
    image: '/previews/variation-a.jpg',
    topHeight: '~160px above the feed',
    highlights: [
      'Maximum posts visible immediately on a 360px phone',
      'Single slim strip: 100L–400L, CGPA, recent courses & Shield %',
      'Solid sticky underline tabs (For You | UNILAG Updates | Yard)',
      'Compact single-row composer with Photo, Snap Assignment & Poll',
      'Hairline-divided flat feed rows + slim 1-line Campus Wars strip',
      'Zero large community cards and zero floating buttons',
    ],
  },
  {
    id: 'b' as const,
    name: 'Variation B — Campus Desk',
    subtitle: 'Threads / Discord calm card-rhythm layout',
    image: '/previews/variation-b.jpg',
    topHeight: '~215px above the feed',
    highlights: [
      'Softer paper canvas (#F2F1EC) with elevated white rounded cards',
      'Dedicated 1-line Status Ribbon: Shield 34%, 4d Streak, #1 UNILAG',
      'Solid sticky segmented pill tabs (For You | UNILAG Updates | Yard)',
      'Compact rounded composer card with labeled Photo, Snap Q & Poll pills',
      'Clearer card separation for photo posts, replies & Fact or Cap card',
      'Zero large community cards and zero floating buttons',
    ],
  },
];

export default function HomepageVariationsPreviewPage() {
  const [viewMode, setViewMode] = useState<ViewMode>('compare');
  const [zoomed, setZoomed] = useState<{ title: string; src: string } | null>(null);

  const visible =
    viewMode === 'compare'
      ? VARIATIONS
      : VARIATIONS.filter((item) => item.id === viewMode);

  return (
    <div className="min-h-screen bg-[#F4F5F8] text-[#0F172A]">
      <header className="sticky top-0 z-20 border-b border-[#E2E6EE] bg-[#F4F5F8]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E2E6EE] bg-white text-[#0F172A] hover:bg-[#F0EFEA]"
              aria-label="Back to Jotta"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2.2} />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate font-heading text-sm font-extrabold sm:text-base">
                Homepage Redesign Variations
              </h1>
              <p className="truncate text-[11px] text-[#475569]">
                Preview only · live homepage &amp; DB unchanged
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center rounded-full border border-[#E2E6EE] bg-white p-0.5 text-xs font-semibold">
            {(
              [
                { id: 'compare', label: 'Both' },
                { id: 'a', label: 'A' },
                { id: 'b', label: 'B' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setViewMode(opt.id)}
                className={`rounded-full px-3 py-1 transition-colors ${
                  viewMode === opt.id
                    ? 'bg-[#059669] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="rounded-2xl border border-[#E2E6EE] bg-white p-4 text-sm text-[#475569]">
          <p className="font-heading font-bold text-[#0F172A]">
            Compare both Emerald &amp; Paper concepts, then tell me which one to build.
          </p>
          <p className="mt-1 text-xs leading-relaxed">
            Tap either mockup to inspect it full-screen. Both concepts are designed for 360px
            Android screens with light &amp; dark modes, zero heavy blur, no floating buttons, and
            large Campus Communities cards moved into The Yard.
          </p>
        </div>

        <div
          className={`grid gap-6 ${
            viewMode === 'compare' ? 'md:grid-cols-2' : 'mx-auto max-w-md'
          }`}
        >
          {visible.map((variant) => (
            <section
              key={variant.id}
              className="flex flex-col overflow-hidden rounded-3xl border border-[#E2E6EE] bg-white shadow-sm"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#E2E6EE] p-4">
                <div>
                  <h2 className="font-heading text-base font-extrabold text-[#0F172A]">
                    {variant.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#475569]">{variant.subtitle}</p>
                </div>
                <span className="shrink-0 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-bold text-[#059669]">
                  {variant.topHeight}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setZoomed({ title: variant.name, src: variant.image })}
                className="group relative flex items-center justify-center bg-[#EBEEF4] p-4"
              >
                <img
                  src={variant.image}
                  alt={variant.name}
                  className="mx-auto max-h-[640px] w-full max-w-[360px] rounded-2xl border border-[#E2E6EE] object-contain shadow-md"
                />
                <span className="absolute bottom-6 right-6 inline-flex items-center gap-1 rounded-full bg-[#111827] px-3 py-1.5 text-[11px] font-semibold text-white shadow">
                  <Maximize2 className="h-3 w-3" strokeWidth={2.2} />
                  Tap to zoom
                </span>
              </button>

              <ul className="space-y-2 p-4 text-xs text-[#334155]">
                {variant.highlights.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#059669]"
                      strokeWidth={2.5}
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#E2E6EE] bg-[#F4F5F8] px-4 py-3 text-xs">
                <a
                  href={variant.image}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#059669] hover:underline"
                >
                  Open full image
                </a>
                <span className="font-bold text-[#0F172A]">
                  Reply &ldquo;Build {variant.id.toUpperCase()}&rdquo; in chat
                </span>
              </div>
            </section>
          ))}
        </div>

        {/* Comparison Table */}
        <section className="overflow-x-auto rounded-2xl border border-[#E2E6EE] bg-white">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead className="border-b border-[#E2E6EE] bg-[#F4F5F8] text-[#475569]">
              <tr>
                <th className="px-4 py-3 font-bold">Aspect</th>
                <th className="px-4 py-3 font-bold text-[#059669]">Variation A — Streamline Pulse</th>
                <th className="px-4 py-3 font-bold text-[#059669]">Variation B — Campus Desk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5DF] text-[#334155]">
              <tr>
                <td className="px-4 py-2.5 font-semibold">Feed style</td>
                <td className="px-4 py-2.5">Edge-to-edge hairline rows (X-style)</td>
                <td className="px-4 py-2.5">Rounded white cards on paper (Threads/Discord-style)</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold">Above the fold</td>
                <td className="px-4 py-2.5">Maximum density (~160px top stack)</td>
                <td className="px-4 py-2.5">Balanced spacing (~215px top stack)</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold">Shield &amp; Campus Wars</td>
                <td className="px-4 py-2.5">Chip in shortcut strip + inline ranking strip</td>
                <td className="px-4 py-2.5">Compact 1-row 3-chip status ribbon under header</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold">Filter tabs</td>
                <td className="px-4 py-2.5">Emerald underline tabs</td>
                <td className="px-4 py-2.5">Segmented pill tabs</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <p className="font-heading font-bold">Note on schema &amp; business logic</p>
          <p className="mt-1 leading-relaxed">
            No database schemas were changed. Student-created polls (beyond the daily admin
            CampusPoll) and true standalone quoted posts (beyond bordered reply quotes) would
            require separate approved additive migrations later.
          </p>
        </section>
      </main>

      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomed.title}
          className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white"
          onClick={() => setZoomed(null)}
        >
          <div className="flex items-center justify-between px-4 py-3">
            <p className="text-sm font-bold">{zoomed.title}</p>
            <button
              type="button"
              onClick={() => setZoomed(null)}
              aria-label="Close zoom view"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 hover:bg-white/25"
            >
              <X className="h-5 w-5" strokeWidth={2.2} />
            </button>
          </div>
          <div
            className="flex flex-1 items-center justify-center overflow-auto p-4"
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={zoomed.src}
              alt={zoomed.title}
              className="max-h-full max-w-full rounded-2xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
