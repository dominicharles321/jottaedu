'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BellOff,
  Check,
  CheckCheck,
  Image as ImageIcon,
  Maximize2,
  Mic,
  MoreVertical,
  Pause,
  Play,
  Send,
  Sparkles,
  X,
} from 'lucide-react';

type ConceptId = 'cyber' | 'bento' | 'aurora';
type DisplayMode = 'live' | 'renders';

interface ConceptMeta {
  id: ConceptId;
  number: string;
  name: string;
  tagline: string;
  image: string;
  badge: string;
  highlights: string[];
}

const CONCEPTS: ConceptMeta[] = [
  {
    id: 'cyber',
    number: '1',
    name: 'Cyber Glass & Waveforms',
    tagline: 'Luminous cyan pills, violet reply rails & glowing live-typing chip',
    image: '/previews/yard-cyber-glass.jpg',
    badge: 'High Energy',
    highlights: [
      'True OLED pitch-black (#000000) with frosted obsidian (#070A0F) header & dock',
      'Luminous cyan (#22D3EE) outgoing bubbles with crisp dark ink (#01131A)',
      'Incoming bubbles (#0F141E) with violet (#B08CFF) left quote rail',
      'Dual-tone cyan/violet audio waveform + floating "typing..." glow pill',
    ],
  },
  {
    id: 'bento',
    number: '2',
    name: 'Midnight Bento Study Chat',
    tagline: 'Split header micro-cards, neon-bordered obsidian bubbles & course badge',
    image: '/previews/yard-midnight-bento.jpg',
    badge: 'Academic Tech',
    highlights: [
      'Split bento header: classmate card + shared course badge (MTH 201) & mute switch',
      'Glossy obsidian outgoing cards with #22D3EE border glow (easy on night reading)',
      'Asymmetric modern corners with subtle top inner sheen and clean hairline grid',
      'Structured media/quote cards with neat reaction dock underneath',
    ],
  },
  {
    id: 'aurora',
    number: '3',
    name: 'Aurora Gradient Ink',
    tagline: 'Cyan-to-violet gradient capsules, floating reply tags & emerald audio',
    image: '/previews/yard-aurora-minimal.jpg',
    badge: 'Gen-Z Minimal',
    highlights: [
      'Spacious edge-to-edge OLED canvas with subtle cyan + violet ambient edge glow',
      'Smooth #22D3EE → #B08CFF gradient capsules on your messages',
      'Floating translucent reply tags anchored neatly above message capsules',
      'Positive emerald (#10E898) audio play trigger & frequency waveform',
    ],
  },
];

const WAVEFORM_BARS = [35, 65, 90, 48, 82, 55, 100, 70, 40, 88, 60, 45, 78, 52, 92, 62, 38, 72];

function LiveConceptPhone({
  concept,
}: {
  concept: ConceptMeta;
}) {
  const [playingVoice, setPlayingVoice] = useState(false);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({
    m1: true,
    m3: false,
  });
  const [draft, setDraft] = useState('');
  const [extraMessages, setExtraMessages] = useState<string[]>([]);

  const toggleLike = (id: string) => {
    setLikedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    setExtraMessages((prev) => [...prev.slice(-2), clean]);
    setDraft('');
  };

  const isCyber = concept.id === 'cyber';
  const isBento = concept.id === 'bento';
  const isAurora = concept.id === 'aurora';

  return (
    <div
      className={`mx-auto flex w-full max-w-[360px] flex-col overflow-hidden rounded-[28px] border bg-[#000000] text-[#F8FAFC] ${
        isAurora
          ? 'border-[#22D3EE]/35 shadow-[0_0_24px_rgba(176,140,255,0.2)]'
          : isBento
            ? 'border-white/15'
            : 'border-[#22D3EE]/25 shadow-[0_0_20px_rgba(34,211,238,0.14)]'
      }`}
    >
      {/* Header */}
      {isBento ? (
        <div className="grid grid-cols-[1fr_auto] gap-2 border-b border-white/10 bg-[#070A0F] p-2.5">
          <div className="flex min-w-0 items-center gap-2 rounded-2xl border border-white/10 bg-[#0F141E] px-2.5 py-2">
            <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#B08CFF]/20 text-xs font-extrabold text-[#D4BEFF] ring-2 ring-[#B08CFF]/60">
              AD
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0F141E] bg-[#10E898]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">@Ada_MED</p>
              <p className="truncate text-[10px] text-[#9AA7BA]">UI · Nursing · 300L</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-2xl border border-white/10 bg-[#0F141E] px-2.5 py-2">
            <span className="rounded-lg bg-[#22D3EE]/15 px-2 py-1 text-[10px] font-bold text-[#22D3EE]">
              MTH 201
            </span>
            <BellOff className="h-3.5 w-3.5 text-[#9AA7BA]" />
          </div>
        </div>
      ) : (
        <div
          className={`flex items-center justify-between gap-2 border-b border-white/10 px-3 py-2.5 ${
            isAurora ? 'bg-[#070A0F]/95' : 'bg-[#070A0F]'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#0F141E] text-[#9AA7BA]">
              <ArrowLeft className="h-3.5 w-3.5" />
            </span>
            <div
              className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ring-2 ${
                isAurora
                  ? 'bg-gradient-to-br from-[#22D3EE]/25 to-[#B08CFF]/25 text-[#F8FAFC] ring-[#B08CFF]/60'
                  : 'bg-[#22D3EE]/15 text-[#67E8F9] ring-[#22D3EE]/65'
              }`}
            >
              {isAurora ? 'KL' : 'TL'}
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#070A0F] bg-[#10E898]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold">
                {isAurora ? '@Kola_ENG' : '@Tolu_CSC'}
              </p>
              <p className="truncate text-[10px] text-[#10E898]">
                {isAurora ? 'OAU · 100L · Online' : 'UNILAG · 200L · Online'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-[#0F141E] text-[#9AA7BA]">
              <BellOff className="h-3.5 w-3.5" />
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-[#0F141E] text-[#9AA7BA]">
              <MoreVertical className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      )}

      {/* Message Stream */}
      <div className="flex flex-col gap-3 bg-[#000000] px-3 py-3.5 text-[12px]">
        {/* Incoming message with reply quote */}
        <div className="flex flex-col items-start">
          {isAurora && (
            <span className="mb-1 rounded-full border border-white/10 bg-[#0F141E] px-2.5 py-0.5 text-[10px] text-[#9AA7BA]">
              Replying to @You: &ldquo;Chain rule step 2&rdquo;
            </span>
          )}
          <div
            className={`max-w-[84%] border px-3 py-2.5 ${
              isBento
                ? 'rounded-2xl rounded-tl-md border-white/10 bg-[#0F141E]'
                : isAurora
                  ? 'rounded-3xl rounded-tl-md border-white/10 bg-[#0F141E]'
                  : 'rounded-2xl rounded-tl-sm border-white/10 bg-[#0F141E]'
            }`}
          >
            {!isAurora && (
              <div className="mb-1.5 rounded-lg border-l-2 border-[#B08CFF] bg-[#B08CFF]/10 px-2 py-1 text-[10.5px] text-[#D4BEFF]">
                <span className="font-bold">You:</span> Wait, why did x² become 2x?
              </div>
            )}
            <p className="leading-relaxed text-[#F8FAFC]">
              Because the exponent drops in front and reduces by 1. Want the breakdown note?
            </p>
            <div className="mt-1 flex items-center justify-between gap-2 text-[9.5px] text-[#64748B]">
              <span>10:41 AM</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => toggleLike('m1')}
            className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors ${
              likedIds.m1
                ? 'border-[#B08CFF]/50 bg-[#B08CFF]/15 text-[#D4BEFF]'
                : 'border-white/10 bg-[#070A0F] text-[#9AA7BA]'
            }`}
          >
            <span>🔥</span>
            <span>{likedIds.m1 ? 2 : 1}</span>
          </button>
        </div>

        {/* Outgoing bubble */}
        <div className="flex flex-col items-end">
          <div
            className={`max-w-[84%] px-3 py-2.5 ${
              isCyber
                ? 'rounded-2xl rounded-br-sm bg-[#22D3EE] text-[#01131A] shadow-[0_0_14px_rgba(34,211,238,0.22)]'
                : isBento
                  ? 'rounded-2xl rounded-br-md border border-[#22D3EE]/55 bg-[#22D3EE]/12 text-[#F8FAFC] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'rounded-3xl rounded-br-md bg-gradient-to-r from-[#22D3EE] to-[#B08CFF] text-[#041019]'
            }`}
          >
            <p className="font-medium leading-relaxed">
              Yes abeg! Drop the voice explanation for question 3 too 🙏
            </p>
            <div
              className={`mt-1 flex items-center justify-end gap-1 text-[9.5px] ${
                isBento ? 'text-[#67E8F9]' : 'text-[#01131A]/75'
              }`}
            >
              <span>10:42 AM</span>
              <CheckCheck className="h-3 w-3" />
            </div>
          </div>
        </div>

        {/* Voice Note Bubble */}
        <div className="flex flex-col items-start">
          <div className="flex w-[84%] items-center gap-2.5 rounded-2xl border border-white/10 bg-[#0F141E] px-2.5 py-2">
            <button
              type="button"
              onClick={() => setPlayingVoice((v) => !v)}
              aria-label={playingVoice ? 'Pause sample voice note' : 'Play sample voice note'}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                isAurora
                  ? 'bg-[#10E898] text-[#022014]'
                  : 'bg-[#22D3EE] text-[#01131A]'
              }`}
            >
              {playingVoice ? (
                <Pause className="h-3.5 w-3.5" fill="currentColor" />
              ) : (
                <Play className="ml-0.5 h-3.5 w-3.5" fill="currentColor" />
              )}
            </button>
            <div className="flex flex-1 items-center gap-[2px]">
              {WAVEFORM_BARS.map((height, idx) => (
                <span
                  key={idx}
                  style={{ height: `${Math.max(5, Math.round(height * 0.22))}px` }}
                  className={`flex-1 rounded-full ${
                    idx < 7 || playingVoice
                      ? isAurora
                        ? 'bg-[#10E898]'
                        : idx % 2 === 0
                          ? 'bg-[#22D3EE]'
                          : 'bg-[#B08CFF]'
                      : 'bg-white/20'
                  }`}
                />
              ))}
            </div>
            <span className="rounded-full bg-[#070A0F] px-2 py-0.5 text-[10px] font-bold tabular-nums text-[#9AA7BA]">
              0:18
            </span>
          </div>
        </div>

        {/* User sent test messages in interactive preview */}
        {extraMessages.map((msg, i) => (
          <div key={`${msg}-${i}`} className="flex flex-col items-end">
            <div
              className={`max-w-[84%] px-3 py-2 ${
                isCyber
                  ? 'rounded-2xl rounded-br-sm bg-[#22D3EE] text-[#01131A]'
                  : isBento
                    ? 'rounded-2xl rounded-br-md border border-[#22D3EE]/55 bg-[#22D3EE]/12 text-[#F8FAFC]'
                    : 'rounded-3xl rounded-br-md bg-gradient-to-r from-[#22D3EE] to-[#B08CFF] text-[#041019]'
              }`}
            >
              <p className="font-medium">{msg}</p>
            </div>
          </div>
        ))}

        {/* Typing indicator pill */}
        <div className="flex items-center justify-start">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/10 px-2.5 py-1 text-[10.5px] font-semibold text-[#67E8F9]">
            <span>{isBento ? 'Ada' : isAurora ? 'Kola' : 'Tolu'} is typing</span>
            <span className="inline-flex gap-0.5">
              <span className="h-1 w-1 rounded-full bg-[#22D3EE]" />
              <span className="h-1 w-1 rounded-full bg-[#B08CFF]" />
              <span className="h-1 w-1 rounded-full bg-[#10E898]" />
            </span>
          </span>
        </div>
      </div>

      {/* Interactive Composer Dock */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-1.5 border-t border-white/10 bg-[#070A0F] px-2.5 py-2.5"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center border border-white/10 bg-[#0F141E] text-[#9AA7BA] ${
            isBento ? 'rounded-xl' : 'rounded-full'
          }`}
        >
          <ImageIcon className="h-4 w-4" />
        </span>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center border border-white/10 bg-[#0F141E] text-[#9AA7BA] ${
            isBento ? 'rounded-xl' : 'rounded-full'
          }`}
        >
          <Mic className="h-4 w-4" />
        </span>
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Try typing here..."
          className="h-9 min-w-0 flex-1 rounded-full border border-white/10 bg-[#0C1018] px-3 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#22D3EE]/50 focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Test send"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            isAurora
              ? 'bg-gradient-to-r from-[#22D3EE] to-[#B08CFF] text-[#041019]'
              : 'bg-[#22D3EE] text-[#01131A]'
          }`}
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}

export default function YardConceptsPreviewPage() {
  const [mode, setMode] = useState<DisplayMode>('live');
  const [zoomed, setZoomed] = useState<{ title: string; src: string } | null>(null);

  return (
    <div className="min-h-screen bg-[#000000] text-[#F8FAFC]">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#070A0F]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/?tab=yard"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#0F141E] text-[#F8FAFC] hover:border-[#22D3EE]/40"
              aria-label="Back to The Yard"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={2.2} />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate font-heading text-sm font-extrabold sm:text-base">
                The Yard DM Visual Concepts
              </h1>
              <p className="truncate text-[11px] text-[#9AA7BA]">
                3 youthful styles in Midnight, Cyan (#22D3EE), Violet (#B08CFF) &amp; Emerald (#10E898)
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center rounded-full border border-white/15 bg-[#0F141E] p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode('live')}
              className={`rounded-full px-3 py-1 transition-colors ${
                mode === 'live' ? 'bg-[#22D3EE] text-[#01131A]' : 'text-[#9AA7BA] hover:text-white'
              }`}
            >
              Live UI
            </button>
            <button
              type="button"
              onClick={() => setMode('renders')}
              className={`rounded-full px-3 py-1 transition-colors ${
                mode === 'renders'
                  ? 'bg-[#B08CFF] text-[#12042B]'
                  : 'text-[#9AA7BA] hover:text-white'
              }`}
            >
              Pictures
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#070A0F] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-1.5 font-heading text-sm font-bold text-[#F8FAFC]">
              <Sparkles className="h-4 w-4 text-[#22D3EE]" />
              Test all 3 live on your phone, or switch to &ldquo;Pictures&rdquo; to inspect full renders
            </p>
            <p className="mt-1 text-xs text-[#9AA7BA]">
              Tap the voice note play button, reaction pills, or type a quick test message inside any card below.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            {CONCEPTS.map((c) => (
              <a
                key={c.id}
                href={c.image}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-white/15 bg-[#0F141E] px-3 py-1 text-[#67E8F9] hover:border-[#22D3EE]/50"
              >
                Image {c.number}
              </a>
            ))}
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {CONCEPTS.map((concept) => (
            <section
              key={concept.id}
              className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#070A0F]"
            >
              <div className="flex items-start justify-between gap-3 border-b border-white/10 p-4">
                <div>
                  <h2 className="font-heading text-base font-extrabold text-[#F8FAFC]">
                    {concept.number}. {concept.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#9AA7BA]">{concept.tagline}</p>
                </div>
                <span className="shrink-0 rounded-full border border-[#22D3EE]/30 bg-[#22D3EE]/12 px-2.5 py-1 text-[10.5px] font-bold text-[#67E8F9]">
                  {concept.badge}
                </span>
              </div>

              <div className="bg-[#030508] p-4">
                {mode === 'live' ? (
                  <LiveConceptPhone concept={concept} />
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setZoomed({ title: `${concept.number}. ${concept.name}`, src: concept.image })
                    }
                    className="group relative flex w-full items-center justify-center"
                  >
                    <img
                      src={concept.image}
                      alt={concept.name}
                      className="mx-auto max-h-[600px] w-full max-w-[340px] rounded-2xl border border-white/10 object-contain shadow-lg"
                    />
                    <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#070A0F]/90 px-3 py-1.5 text-[11px] font-semibold text-white">
                      <Maximize2 className="h-3 w-3 text-[#22D3EE]" strokeWidth={2.2} />
                      Zoom
                    </span>
                  </button>
                )}
              </div>

              <ul className="space-y-2 p-4 text-xs text-[#CBD5E1]">
                {concept.highlights.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10E898]"
                      strokeWidth={2.5}
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/10 bg-[#0C1018] px-4 py-3 text-xs">
                <a
                  href={concept.image}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-[#22D3EE] hover:underline"
                >
                  Open picture link
                </a>
                <span className="font-bold text-[#F8FAFC]">
                  Pick Option {concept.number}
                </span>
              </div>
            </section>
          ))}
        </div>
      </main>

      {zoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setZoomed(null)}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#070A0F]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <span className="font-heading text-sm font-bold text-[#F8FAFC]">{zoomed.title}</span>
              <button
                type="button"
                onClick={() => setZoomed(null)}
                aria-label="Close zoom view"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0F141E] text-[#9AA7BA] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto p-3">
              <img
                src={zoomed.src}
                alt={zoomed.title}
                className="mx-auto max-h-[78vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
