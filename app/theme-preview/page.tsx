'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Camera,
  ChevronRight,
  Flame,
  Home,
  MessageSquare,
  Moon,
  Search,
  Sun,
  Ticket,
  Zap,
} from 'lucide-react';

type PaletteId = 'emerald' | 'ink' | 'indigo';

interface PaletteConfig {
  id: PaletteId;
  name: string;
  vibe: string;
  light: {
    canvas: string;
    card: string;
    muted: string;
    text: string;
    subtext: string;
    primaryBg: string;
    primaryText: string;
    primarySoftBg: string;
    primarySoftText: string;
    popBg: string;
    popText: string;
    popSoftBg: string;
    heroBg: string;
    heroText: string;
    heroSub: string;
    shadow: string;
  };
  dark: {
    canvas: string;
    card: string;
    muted: string;
    text: string;
    subtext: string;
    primaryBg: string;
    primaryText: string;
    primarySoftBg: string;
    primarySoftText: string;
    popBg: string;
    popText: string;
    popSoftBg: string;
    heroBg: string;
    heroText: string;
    heroSub: string;
    shadow: string;
  };
}

const PALETTES: PaletteConfig[] = [
  {
    id: 'emerald',
    name: '1. Emerald & Paper',
    vibe: 'Warm, academic, calm, subtly Naija',
    light: {
      canvas: '#F8F7F4',
      card: '#FFFFFF',
      muted: '#F0EFEA',
      text: '#111827',
      subtext: '#64748B',
      primaryBg: '#047857',
      primaryText: '#FFFFFF',
      primarySoftBg: '#ECFDF5',
      primarySoftText: '#047857',
      popBg: '#EA580C',
      popText: '#FFFFFF',
      popSoftBg: '#FFF7ED',
      heroBg: '#064E3B',
      heroText: '#FFFFFF',
      heroSub: '#D1FAE5',
      shadow: '0 2px 12px rgba(17, 24, 39, 0.05)',
    },
    dark: {
      canvas: '#0C1210',
      card: '#131C19',
      muted: '#1B2723',
      text: '#F3F6F4',
      subtext: '#9CB0A8',
      primaryBg: '#10B981',
      primaryText: '#052E16',
      primarySoftBg: '#122E24',
      primarySoftText: '#6EE7B7',
      popBg: '#FB923C',
      popText: '#431407',
      popSoftBg: '#2B1A10',
      heroBg: '#065F46',
      heroText: '#FFFFFF',
      heroSub: '#D1FAE5',
      shadow: '0 2px 14px rgba(0, 0, 0, 0.25)',
    },
  },
  {
    id: 'ink',
    name: '2. Ink Black & Orange',
    vibe: 'Bold, editorial, modern, zero clutter',
    light: {
      canvas: '#F7F6F2',
      card: '#FFFFFF',
      muted: '#EFECE6',
      text: '#111111',
      subtext: '#66635E',
      primaryBg: '#111111',
      primaryText: '#FFFFFF',
      primarySoftBg: '#ECEAE4',
      primarySoftText: '#111111',
      popBg: '#F97316',
      popText: '#FFFFFF',
      popSoftBg: '#FFF4EC',
      heroBg: '#111111',
      heroText: '#FFFFFF',
      heroSub: '#D4D4D8',
      shadow: '0 2px 12px rgba(17, 17, 17, 0.05)',
    },
    dark: {
      canvas: '#0D0D0D',
      card: '#161616',
      muted: '#222222',
      text: '#F5F5F5',
      subtext: '#A1A1AA',
      primaryBg: '#F5F5F5',
      primaryText: '#111111',
      primarySoftBg: '#262626',
      primarySoftText: '#F5F5F5',
      popBg: '#FB923C',
      popText: '#1C0D02',
      popSoftBg: '#2E180A',
      heroBg: '#F97316',
      heroText: '#FFFFFF',
      heroSub: '#FFEDD5',
      shadow: '0 2px 14px rgba(0, 0, 0, 0.35)',
    },
  },
  {
    id: 'indigo',
    name: '3. Indigo & Mint',
    vibe: 'Clean, Notion-like, sharp student energy',
    light: {
      canvas: '#F8FAFC',
      card: '#FFFFFF',
      muted: '#F1F5F9',
      text: '#0F172A',
      subtext: '#64748B',
      primaryBg: '#4338CA',
      primaryText: '#FFFFFF',
      primarySoftBg: '#EEF2FF',
      primarySoftText: '#4338CA',
      popBg: '#059669',
      popText: '#FFFFFF',
      popSoftBg: '#ECFDF5',
      heroBg: '#312E81',
      heroText: '#FFFFFF',
      heroSub: '#E0E7FF',
      shadow: '0 2px 12px rgba(15, 23, 42, 0.05)',
    },
    dark: {
      canvas: '#0B0F1A',
      card: '#13192B',
      muted: '#1C243B',
      text: '#F1F5F9',
      subtext: '#94A3B8',
      primaryBg: '#6366F1',
      primaryText: '#FFFFFF',
      primarySoftBg: '#1E2448',
      primarySoftText: '#A5B4FC',
      popBg: '#34D399',
      popText: '#022C22',
      popSoftBg: '#0F2922',
      heroBg: '#3730A3',
      heroText: '#FFFFFF',
      heroSub: '#E0E7FF',
      shadow: '0 2px 14px rgba(0, 0, 0, 0.3)',
    },
  },
];

function SamplePhone({ palette, dark }: { palette: PaletteConfig; dark: boolean }) {
  const c = dark ? palette.dark : palette.light;

  return (
    <div
      className="flex flex-col overflow-hidden rounded-[26px] transition-colors"
      style={{ backgroundColor: c.canvas, color: c.text, boxShadow: '0 10px 30px rgba(0,0,0,0.08)' }}
    >
      {/* Mini Header */}
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <div className="flex items-center gap-2">
          <span
            className="flex h-7 w-7 items-center justify-center rounded-lg"
            style={{ backgroundColor: c.primaryBg, color: c.primaryText }}
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={2.2} />
          </span>
          <span className="font-heading text-base font-extrabold tracking-tight">Jotta</span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-bold tabular-nums"
            style={{ backgroundColor: c.popSoftBg, color: c.popBg }}
          >
            <Flame className="h-3 w-3" strokeWidth={2.2} />
            4d
          </span>
          <span
            className="relative flex h-8 w-8 items-center justify-center rounded-full"
            style={{ backgroundColor: c.card, color: c.text, boxShadow: c.shadow }}
          >
            <Bell className="h-4 w-4" strokeWidth={2} />
            <span
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full"
              style={{ backgroundColor: c.popBg }}
            />
          </span>
        </div>
      </div>

      {/* Greeting */}
      <div className="px-4 pb-3 pt-1">
        <p className="font-heading text-lg font-extrabold leading-tight">Evening, @tunde</p>
        <p className="text-xs font-medium" style={{ color: c.subtext }}>
          UNILAG · 200 Level
        </p>
      </div>

      <div className="space-y-3 px-4 pb-4">
        {/* School Updates Card */}
        <section
          className="rounded-2xl p-3.5"
          style={{ backgroundColor: c.card, boxShadow: c.shadow }}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="font-heading text-xs font-bold">UNILAG Updates</h3>
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: c.popSoftBg, color: c.popBg }}
            >
              Deadline
            </span>
          </div>
          <div className="space-y-2.5">
            <div className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.popBg }} />
              <div>
                <p className="text-xs font-semibold leading-snug">GST 101 test moved to Thursday</p>
                <p className="text-[11px]" style={{ color: c.subtext }}>Faculty of Arts · 9:00 AM</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: c.primaryBg }} />
              <div>
                <p className="text-xs font-semibold leading-snug">Course reg portal closes Friday</p>
                <p className="text-[11px]" style={{ color: c.subtext }}>11:59 PM deadline</p>
              </div>
            </div>
          </div>
        </section>

        {/* Search + Pills */}
        <div className="space-y-2">
          <div
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs"
            style={{ backgroundColor: c.card, color: c.subtext, boxShadow: c.shadow }}
          >
            <Search className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Search course or topic...</span>
          </div>
          <div className="flex gap-1.5">
            <span
              className="rounded-full px-3 py-1 text-[11px] font-bold"
              style={{ backgroundColor: c.primaryBg, color: c.primaryText }}
            >
              GST 101
            </span>
            <span
              className="rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{ backgroundColor: c.card, color: c.text, boxShadow: c.shadow }}
            >
              PUH 101
            </span>
            <span
              className="rounded-full px-3 py-1 text-[11px] font-semibold"
              style={{ backgroundColor: c.card, color: c.text, boxShadow: c.shadow }}
            >
              CGPA
            </span>
          </div>
        </div>

        {/* Two Action Tiles */}
        <div className="grid grid-cols-2 gap-2.5">
          <div
            className="rounded-2xl p-3.5"
            style={{ backgroundColor: c.heroBg, color: c.heroText }}
          >
            <span className="mb-2 inline-flex rounded-lg bg-white/15 p-1.5">
              <Zap className="h-4 w-4" strokeWidth={2} />
            </span>
            <p className="font-heading text-xs font-bold">Fact or Cap?</p>
            <p className="mt-0.5 text-[11px]" style={{ color: c.heroSub }}>Daily 30s quiz</p>
          </div>
          <div
            className="rounded-2xl p-3.5"
            style={{ backgroundColor: c.card, color: c.text, boxShadow: c.shadow }}
          >
            <span
              className="mb-2 inline-flex rounded-lg p-1.5"
              style={{ backgroundColor: c.primarySoftBg, color: c.primarySoftText }}
            >
              <Camera className="h-4 w-4" strokeWidth={2} />
            </span>
            <p className="font-heading text-xs font-bold">Snap Task</p>
            <p className="mt-0.5 text-[11px]" style={{ color: c.subtext }}>Step-by-step</p>
          </div>
        </div>

        {/* Campus Yard Preview */}
        <section
          className="rounded-2xl p-3.5"
          style={{ backgroundColor: c.card, boxShadow: c.shadow }}
        >
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-heading text-xs font-bold">The Campus Yard</h3>
            <span className="flex items-center text-[11px] font-semibold" style={{ color: c.primarySoftText }}>
              Open <ChevronRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="rounded-xl p-2.5" style={{ backgroundColor: c.muted }}>
            <p className="text-[11px] font-bold">
              @amaka_med{' '}
              <span className="font-normal" style={{ color: c.subtext }}>· UNILAG 200L</span>
            </p>
            <p className="mt-1 text-xs leading-snug">
              3 questions from our test came straight out of the PUH 101 60-second gist.
            </p>
          </div>
        </section>
      </div>

      {/* Bottom Nav Preview */}
      <div
        className="flex items-center justify-around px-2 py-2.5"
        style={{ backgroundColor: c.card }}
      >
        <Home className="h-4 w-4" style={{ color: c.primarySoftText }} strokeWidth={2.2} />
        <MessageSquare className="h-4 w-4" style={{ color: c.subtext }} strokeWidth={2} />
        <Zap className="h-4 w-4" style={{ color: c.subtext }} strokeWidth={2} />
        <BookOpen className="h-4 w-4" style={{ color: c.subtext }} strokeWidth={2} />
        <Ticket className="h-4 w-4" style={{ color: c.subtext }} strokeWidth={2} />
      </div>
    </div>
  );
}

export default function ThemePreviewPage() {
  const [dark, setDark] = useState(false);
  const [selected, setSelected] = useState<PaletteId>('emerald');

  return (
    <main className="min-h-screen bg-[#ECEBE6] px-4 py-6 text-[#111827]">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              aria-label="Back to Jotta home"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#111827] shadow-sm"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div>
              <h1 className="font-heading text-lg font-extrabold">Pick Jotta&apos;s Color Direction</h1>
              <p className="text-xs text-[#64748B]">Compare all 3 palettes with borderless soft cards and the new School Updates layout.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setDark((value) => !value)}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#111827] shadow-sm"
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {dark ? 'Switch to Light Mode' : 'Preview Dark Mode'}
          </button>
        </header>

        {/* Mobile Quick Switcher */}
        <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {PALETTES.map((palette) => (
            <button
              key={palette.id}
              type="button"
              onClick={() => setSelected(palette.id)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${
                selected === palette.id ? 'bg-[#111827] text-white' : 'bg-white text-[#475569]'
              }`}
            >
              {palette.name}
            </button>
          ))}
        </div>

        {/* Side-by-side on desktop, selected on mobile */}
        <div className="grid gap-6 lg:grid-cols-3">
          {PALETTES.map((palette) => (
            <div
              key={palette.id}
              className={`space-y-3 ${selected === palette.id ? 'block' : 'hidden lg:block'}`}
            >
              <div className="px-1">
                <h2 className="font-heading text-sm font-extrabold">{palette.name}</h2>
                <p className="text-xs text-[#64748B]">{palette.vibe}</p>
              </div>
              <SamplePhone palette={palette} dark={dark} />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
