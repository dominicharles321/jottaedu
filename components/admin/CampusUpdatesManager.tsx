'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  LoaderCircle,
  Megaphone,
  Pin,
  Trash2,
} from 'lucide-react';

type UpdateCategory = 'EXAM' | 'DEADLINE' | 'CAMPUS' | 'LIBRARY';

interface CampusUpdateItem {
  id: string;
  schoolShort: string;
  source: string;
  category: UpdateCategory;
  title: string;
  summary: string;
  isPinned: boolean;
  likes: number;
  createdAt: string;
}

interface CampusUpdatesManagerProps {
  isDarkMode: boolean;
  schools: Array<{ id: string; shortName: string; fullName: string }>;
}

export function CampusUpdatesManager({ isDarkMode, schools }: CampusUpdatesManagerProps) {
  const [updates, setUpdates] = useState<CampusUpdateItem[]>([]);
  const [dbReady, setDbReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const [schoolShort, setSchoolShort] = useState('ALL');
  const [source, setSource] = useState('Academic Notice');
  const [category, setCategory] = useState<UpdateCategory>('CAMPUS');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [isPinned, setIsPinned] = useState(false);

  const surface = isDarkMode
    ? 'border-[rgba(148,163,184,0.14)] bg-[#070A0F] text-[#F8FAFC]'
    : 'border-[#DCE3EE] bg-white text-[#0F172A]';
  const inputCls = isDarkMode
    ? 'border-[rgba(148,163,184,0.14)] bg-[#0F141E] text-[#F8FAFC] placeholder:text-[#64748B]'
    : 'border-[#DCE3EE] bg-[#F2F5F9] text-[#0F172A] placeholder:text-[#64748B]';
  const muted = isDarkMode ? 'text-[#9AA7BA]' : 'text-[#475569]';
  const btnPrimary = isDarkMode ? 'bg-[#22D3EE] text-[#01131A]' : 'bg-[#0284C7] text-white';

  const loadUpdates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/updates?all=1', { cache: 'no-store' });
      const data = (await response.json()) as {
        updates?: CampusUpdateItem[];
        dbReady?: boolean;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? 'Could not load updates.');
      setUpdates(data.updates ?? []);
      setDbReady(data.dbReady !== false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load updates.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUpdates();
  }, [loadUpdates]);

  const handlePublish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setStatusMsg('');
    try {
      const response = await fetch('/api/updates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schoolShort, source, category, title, summary, isPinned }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Could not publish update.');
      setTitle('');
      setSummary('');
      setIsPinned(false);
      setStatusMsg('Campus update published.');
      await loadUpdates();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not publish update.');
    } finally {
      setSaving(false);
    }
  };

  const togglePin = async (item: CampusUpdateItem) => {
    setError('');
    try {
      const response = await fetch('/api/updates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, isPinned: !item.isPinned }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Could not update pin state.');
      await loadUpdates();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update pin state.');
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    try {
      const response = await fetch(`/api/updates?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Could not delete update.');
      setStatusMsg('Update deleted.');
      await loadUpdates();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete update.');
    }
  };

  return (
    <div className="space-y-4">
      {!dbReady && (
        <p className="flex items-start gap-2 rounded-xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-3 text-xs text-[var(--accent-violet)]" role="status">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Apply the Phase 1 database migration before publishing live Campus Updates.
        </p>
      )}
      {statusMsg && (
        <p className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold ${surface}`} role="status">
          <CheckCircle2 className="h-4 w-4 text-sky-500" />
          {statusMsg}
        </p>
      )}
      {error && (
        <p className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-500" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}

      <form onSubmit={handlePublish} className={`space-y-3 rounded-2xl border p-4 ${surface}`}>
        <div className="flex items-center gap-2">
          <Megaphone className={`h-4 w-4 ${isDarkMode ? 'text-[#22D3EE]' : 'text-[#0284C7]'}`} />
          <h3 className="font-heading text-sm font-bold">Publish Campus Update</h3>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className={`text-xs font-semibold ${muted}`}>
            University
            <select
              value={schoolShort}
              onChange={(e) => setSchoolShort(e.target.value)}
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            >
              <option value="ALL">All Universities</option>
              {schools.map((school) => (
                <option key={school.id} value={school.shortName}>
                  {school.shortName}
                </option>
              ))}
            </select>
          </label>
          <label className={`text-xs font-semibold ${muted}`}>
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as UpdateCategory)}
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            >
              <option value="CAMPUS">Campus</option>
              <option value="DEADLINE">Deadline</option>
              <option value="EXAM">Exam</option>
              <option value="LIBRARY">Library</option>
            </select>
          </label>
          <label className={`text-xs font-semibold ${muted}`}>
            Source label
            <input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              maxLength={48}
              placeholder="Academic Notice"
              className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
            />
          </label>
        </div>

        <label className={`block text-xs font-semibold ${muted}`}>
          Headline
          <input
            required
            minLength={4}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Course registration edit window closes Friday"
            className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
          />
        </label>

        <label className={`block text-xs font-semibold ${muted}`}>
          Summary
          <textarea
            required
            minLength={8}
            maxLength={420}
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Short, verified notice for students..."
            className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${inputCls}`}
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className={`h-4 w-4 ${isDarkMode ? 'accent-[#22D3EE]' : 'accent-[#0284C7]'}`}
            />
            Pin to top of school feed (replaces current pin)
          </label>
          <button
            type="submit"
            disabled={saving || !dbReady}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50 ${btnPrimary}`}
          >
            {saving && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
            Publish Update
          </button>
        </div>
      </form>

      <section className={`space-y-2 rounded-2xl border p-4 ${surface}`}>
        <h3 className="font-heading text-sm font-bold">Published Updates ({updates.length})</h3>
        {loading ? (
          <p className={`text-xs ${muted}`}>Loading updates…</p>
        ) : updates.length === 0 ? (
          <p className={`text-xs ${muted}`}>No campus updates published yet.</p>
        ) : (
          <div className="space-y-2">
            {updates.map((item) => (
              <div
                key={item.id}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3 ${
                  isDarkMode ? 'border-[rgba(148,163,184,0.14)] bg-[#0F141E]' : 'border-[#DCE3EE] bg-[#F2F5F9]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className={isDarkMode ? 'text-[#22D3EE]' : 'text-[#0284C7]'}>
                      {item.schoolShort}
                    </span>
                    <span className={muted}>· {item.category}</span>
                    {item.isPinned && <span className="text-violet-500">· Pinned</span>}
                  </div>
                  <p className="mt-1 text-sm font-bold">{item.title}</p>
                  <p className={`mt-0.5 text-xs ${muted}`}>{item.summary}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void togglePin(item)}
                    aria-label={item.isPinned ? 'Unpin update' : 'Pin update'}
                    className={`rounded-lg p-2 ${item.isPinned ? 'text-violet-500' : muted}`}
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item.id)}
                    aria-label="Delete update"
                    className="rounded-lg p-2 text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
