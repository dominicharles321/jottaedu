'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, FileText, Pin, Play, Send } from 'lucide-react';

type Pill = 'all' | 'dms' | 'groups' | 'trending';

interface Chat {
  id: string;
  kind: 'dm' | 'group';
  name: string;
  course?: string;
  preview: string;
  typing?: boolean;
  time: string;
  unread: number;
  online?: boolean;
}

interface Bubble {
  id: string;
  mine: boolean;
  author?: string;
  text?: string;
  voice?: string;
  time: string;
}

const CHATS: Chat[] = [
  { id: 'g1', kind: 'group', name: 'CSC 201 Study Squad', course: 'CSC 201', preview: 'Tobi: Prof just posted the test timetable', time: '2m', unread: 6 },
  { id: 'd1', kind: 'dm', name: 'Amaka (200L)', preview: 'typing...', typing: true, time: '5m', unread: 0, online: true },
  { id: 'g2', kind: 'group', name: 'GST 101 Past Questions', course: 'GST 101', preview: 'Zainab: Sharing the 2023 paper now', time: '18m', unread: 2 },
  { id: 'd2', kind: 'dm', name: 'Tobi Greatife', preview: 'Abeg send the PUH note', time: '1h', unread: 1, online: true },
  { id: 'g3', kind: 'group', name: 'MTH 102 Revision', course: 'MTH 102', preview: 'You: Calculus drill at 8PM', time: '3h', unread: 0 },
  { id: 'd3', kind: 'dm', name: 'Chidera', preview: 'See you at the library', time: 'Mon', unread: 0 },
];

const SEED_BUBBLES: Bubble[] = [
  { id: 'b1', mine: false, author: 'Tobi', text: 'Prof just posted the test timetable', time: '9:41' },
  { id: 'b2', mine: true, text: 'Seen it. Hall 3, Thursday 10AM', time: '9:42' },
  { id: 'b3', mine: false, author: 'Zainab', voice: '0:24', time: '9:44' },
  { id: 'b4', mine: true, text: 'Who has the Chapter 4 summary?', time: '9:46' },
];

const WAVE = [6, 12, 8, 16, 10, 18, 7, 14, 20, 9, 15, 6, 12, 17, 8, 13, 5, 11];

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function Waveform() {
  return (
    <div className="flex h-6 items-center gap-[2px]" aria-hidden="true">
      {WAVE.map((h, i) => (
        <span key={i} className="w-[3px] rounded-full bg-current opacity-70" style={{ height: h }} />
      ))}
    </div>
  );
}

function ChatRoom({ chat, onBack }: { chat: Chat; onBack: () => void }) {
  const [bubbles, setBubbles] = useState<Bubble[]>(SEED_BUBBLES);
  const [draft, setDraft] = useState('');

  const send = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    setBubbles((current) => [...current, { id: `m${current.length}`, mine: true, text, time: 'now' }]);
    setDraft('');
  };

  return (
    <div className="fixed inset-y-0 left-1/2 z-40 flex w-full max-w-app -translate-x-1/2 flex-col border-x border-line bg-canvas">
      <header className="flex h-header shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
        <button type="button" onClick={onBack} aria-label="Back to chats" className="flex h-9 w-9 items-center justify-center rounded-full text-fg">
          <ArrowLeft className="h-5 w-5" strokeWidth={2.2} />
        </button>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-tint font-heading text-xs font-extrabold text-violet">
          {initials(chat.name)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-sm font-bold text-fg">{chat.name}</p>
          <p className="text-[11px] text-fg-2">{chat.kind === 'group' ? '24 members' : 'Online'}</p>
        </div>
      </header>

      {chat.kind === 'group' && (
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line bg-sub px-4 text-xs">
          <Pin className="h-3.5 w-3.5 text-neon" strokeWidth={2.2} aria-hidden="true" />
          <FileText className="h-3.5 w-3.5 text-violet" strokeWidth={2} aria-hidden="true" />
          <span className="truncate font-semibold text-fg">{chat.course ?? 'Course'} Exam Timetable.pdf</span>
          <span className="ml-auto shrink-0 font-semibold text-neon">Open</span>
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4">
        {bubbles.map((bubble) => (
          <div key={bubble.id} className={`flex ${bubble.mine ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                bubble.mine ? 'rounded-br-md bg-neon-tint text-fg' : 'rounded-bl-md bg-sub text-fg'
              }`}
            >
              {!bubble.mine && bubble.author && chat.kind === 'group' && (
                <p className="mb-0.5 text-[11px] font-bold text-violet">{bubble.author}</p>
              )}
              {bubble.voice ? (
                <div className="flex items-center gap-2 text-neon">
                  <button type="button" aria-label="Play voice note" className="flex h-8 w-8 items-center justify-center rounded-full bg-neon text-neon-fg">
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  </button>
                  <Waveform />
                  <span className="text-[11px] tabular-nums text-fg-2">{bubble.voice}</span>
                </div>
              ) : (
                <p className="leading-snug">{bubble.text}</p>
              )}
              <p className="mt-0.5 text-right text-[10px] tabular-nums text-fg-3">{bubble.time}</p>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={send} className="flex shrink-0 items-center gap-2 border-t border-line bg-surface p-3">
        <input
          type="text"
          aria-label="Message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Message"
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-sub px-4 text-sm text-fg placeholder:text-fg-3 focus:outline-none focus:ring-2 focus:ring-neon"
        />
        <button type="submit" aria-label="Send" className="press flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-neon text-neon-fg">
          <Send className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}

export function YardTab({ trending }: { trending: ReactNode }) {
  const [pill, setPill] = useState<Pill>('all');
  const [openId, setOpenId] = useState<string | null>(null);

  const openChat = CHATS.find((chat) => chat.id === openId) ?? null;
  const rows = CHATS.filter((chat) => pill === 'all' || (pill === 'dms' && chat.kind === 'dm') || (pill === 'groups' && chat.kind === 'group'));

  return (
    <div>
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-line bg-surface px-4 py-2.5 no-scrollbar" role="tablist" aria-label="Yard filters">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'dms', label: 'DMs' },
            { id: 'groups', label: 'Groups' },
            { id: 'trending', label: 'Trending' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={pill === item.id}
            onClick={() => setPill(item.id)}
            className={`h-8 shrink-0 rounded-full px-4 text-xs font-semibold ${pill === item.id ? 'bg-neon text-neon-fg' : 'bg-sub text-fg-2'}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {pill === 'trending' ? (
        <div>
          <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
            {['#UNILAGExamTimetable', '#HostelLightCheck', '#GST101'].map((tag) => (
              <span key={tag} className="rounded-full bg-violet-tint px-2.5 py-1 text-xs font-semibold text-violet">
                {tag}
              </span>
            ))}
          </div>
          {trending}
        </div>
      ) : (
        <ul>
          {rows.map((chat) => (
            <li key={chat.id}>
              <button
                type="button"
                onClick={() => setOpenId(chat.id)}
                className="flex h-[68px] w-full items-center gap-3 border-b border-line px-4 text-left"
              >
                <span className="relative shrink-0">
                  <span className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-sub font-heading text-sm font-extrabold text-fg">
                    {initials(chat.name)}
                  </span>
                  {chat.online && (
                    <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-canvas bg-neon" aria-label="Online" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-heading text-sm font-bold text-fg">{chat.name}</span>
                    {chat.course && (
                      <span className="shrink-0 rounded-full bg-violet-tint px-2 py-0.5 text-[10px] font-semibold text-violet">{chat.course}</span>
                    )}
                  </span>
                  <span className={`mt-0.5 block truncate text-[13px] ${chat.typing ? 'font-semibold text-neon' : 'text-fg-2'}`}>
                    {chat.preview}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1.5">
                  <span className="text-[11px] tabular-nums text-fg-3">{chat.time}</span>
                  {chat.unread > 0 ? (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-neon px-1.5 text-[11px] font-bold tabular-nums text-neon-fg">
                      {chat.unread}
                    </span>
                  ) : (
                    <span className="h-5" />
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {openChat && <ChatRoom chat={openChat} onBack={() => setOpenId(null)} />}
    </div>
  );
}
