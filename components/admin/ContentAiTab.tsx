'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  FileImage,
  ImagePlus,
  LoaderCircle,
  Plus,
  Save,
  Sparkles,
  Upload,
} from 'lucide-react';

type TopicStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

interface Topic {
  id: string;
  courseId: string;
  chapter: string;
  title: string;
  order: number;
  content: string;
  gistSummary: string | null;
  status: TopicStatus;
  isFreePreview: boolean;
  verifiedBy: string | null;
  version: number;
  sizeBytes: number;
}

interface Course {
  id: string;
  code: string;
  title: string;
  description: string;
  level: string;
  subjectType: string;
  isNational: boolean;
  specialInstructions: string | null;
  topics: Topic[];
}

interface ExtractedChapter {
  chapter: string;
  topics: string[];
}

interface ContentAiTabProps {
  isDarkMode: boolean;
}

export function ContentAiTab({ isDarkMode }: ContentAiTabProps) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState('');
  const [topicId, setTopicId] = useState('');
  const [title, setTitle] = useState('');
  const [chapter, setChapter] = useState('');
  const [order, setOrder] = useState(0);
  const [content, setContent] = useState('');
  const [gistSummary, setGistSummary] = useState('');
  const [isFreePreview, setIsFreePreview] = useState(false);
  const [verifiedBy, setVerifiedBy] = useState('');
  const [status, setStatus] = useState<TopicStatus>('DRAFT');
  const [image, setImage] = useState<File | null>(null);
  const [extractedChapters, setExtractedChapters] = useState<ExtractedChapter[]>([]);
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDescription, setCourseDescription] = useState('');
  const [showCourseForm, setShowCourseForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingDiagram, setUploadingDiagram] = useState(false);
  const [seedingCourses, setSeedingCourses] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const diagramFileRef = useRef<HTMLInputElement>(null);

  const palette = useMemo(
    () =>
      isDarkMode
        ? {
            surface: 'border-[rgba(148,163,184,0.14)] bg-[#070A0F]',
            control: 'border-[rgba(148,163,184,0.14)] bg-[#0F141E]',
            primary: 'text-[#F8FAFC]',
            secondary: 'text-[#9AA7BA]',
            accent: 'text-[#22D3EE]',
            button: 'bg-[#22D3EE] text-[#01131A]',
            selected: 'border-[#22D3EE] bg-[rgba(34,211,238,0.14)]',
            input: 'border-[rgba(148,163,184,0.14)] bg-[#0F141E] text-[#F8FAFC] placeholder:text-[#64748B]',
          }
        : {
            surface: 'border-[#DCE3EE] bg-white',
            control: 'border-[#DCE3EE] bg-[#EAF0F6]',
            primary: 'text-[#0F172A]',
            secondary: 'text-[#475569]',
            accent: 'text-[#0284C7]',
            button: 'bg-[#0284C7] text-white',
            selected: 'border-[#0284C7] bg-[rgba(2,132,199,0.12)]',
            input: 'border-[#DCE3EE] bg-white text-[#0F172A] placeholder:text-[#64748B]',
          },
    [isDarkMode]
  );

  const selectedCourse = courses.find((course) => course.id === courseId) ?? null;
  const selectedTopic = selectedCourse?.topics.find((topic) => topic.id === topicId) ?? null;

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/content', { cache: 'no-store' });
      const result = (await response.json()) as { courses?: Course[]; error?: string };
      if (!response.ok || !result.courses) throw new Error(result.error ?? 'Could not load course content.');
      setCourses(result.courses);
      setCourseId((current) => current || result.courses?.[0]?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load course content.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCourses();
  }, [loadCourses]);

  useEffect(() => {
    if (!selectedTopic) {
      return;
    }
    setTitle(selectedTopic.title);
    setChapter(selectedTopic.chapter);
    setOrder(selectedTopic.order);
    setContent(selectedTopic.content);
    setGistSummary(selectedTopic.gistSummary ?? '');
    setIsFreePreview(selectedTopic.isFreePreview);
    setVerifiedBy(selectedTopic.verifiedBy ?? '');
    setStatus(selectedTopic.status);
  }, [selectedTopic, selectedCourse]);

  const runTocExtraction = async () => {
    if (!image) {
      setError('Choose a textbook table-of-contents image first.');
      return;
    }
    setExtracting(true);
    setError('');
    setMessage('');
    try {
      const formData = new FormData();
      formData.set('mode', 'EXTRACT_TOC');
      formData.set('image', image);
      if (selectedCourse) formData.set('courseCode', selectedCourse.code);
      const response = await fetch('/api/admin/ai-generate', { method: 'POST', body: formData });
      const result = (await response.json()) as { chapters?: ExtractedChapter[]; error?: string };
      if (!response.ok || !result.chapters) throw new Error(result.error ?? 'Could not extract the table of contents.');
      setExtractedChapters(result.chapters);
      setMessage(`Extracted ${result.chapters.length} chapter${result.chapters.length === 1 ? '' : 's'}. Select a topic below to use it.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not extract the table of contents.');
    } finally {
      setExtracting(false);
    }
  };

  const generateDraft = async () => {
    if (!selectedCourse || !chapter.trim() || !title.trim()) {
      setError('Select a course and provide a chapter and topic title before generating.');
      return;
    }
    setGenerating(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'GENERATE_NOTE',
          courseCode: selectedCourse.code,
          courseTitle: selectedCourse.title,
          chapter,
          topicTitle: title,
          specialInstructions: selectedCourse.specialInstructions,
        }),
      });
      const result = (await response.json()) as {
        content?: string;
        gistSummary?: string;
        provider?: string;
        error?: string;
      };
      if (!response.ok || !result.content || !result.gistSummary) {
        throw new Error(result.error ?? 'Could not generate the note draft.');
      }
      setContent(result.content);
      setGistSummary(result.gistSummary);
      setStatus('DRAFT');
      setMessage(`Draft generated with ${result.provider ?? 'AI'}. Review it carefully before publishing.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate the note draft.');
    } finally {
      setGenerating(false);
    }
  };

  const createCourse = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'COURSE',
          code: courseCode,
          title: courseTitle,
          description: courseDescription,
        }),
      });
      const result = (await response.json()) as { course?: Course; error?: string };
      if (!response.ok || !result.course) throw new Error(result.error ?? 'Could not create the course.');
      await loadCourses();
      setCourseId(result.course.id);
      setTopicId('');
      setCourseCode('');
      setCourseTitle('');
      setCourseDescription('');
      setShowCourseForm(false);
      setMessage(`Course ${result.course.code} created.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the course.');
    } finally {
      setSaving(false);
    }
  };

  const saveTopic = async (nextStatus: TopicStatus) => {
    if (!courseId || !title.trim() || !chapter.trim()) {
      setError('Choose a course and provide a chapter and topic title.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    const body = {
      title: title.trim(),
      chapter: chapter.trim(),
      order,
      content,
      gistSummary,
      isFreePreview,
      status: nextStatus,
      verifiedBy: verifiedBy.trim() || null,
    };
    try {
      const response = await fetch('/api/admin/content', {
        method: selectedTopic ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selectedTopic ? { topicId: selectedTopic.id, ...body } : {
          type: 'TOPIC',
          courseId,
          ...body,
        }),
      });
      const result = (await response.json()) as { topic?: Topic; error?: string };
      if (!response.ok || !result.topic) throw new Error(result.error ?? 'Could not save the topic.');
      setTopicId(result.topic.id);
      setStatus(result.topic.status);
      await loadCourses();
      setMessage(`Topic saved as ${nextStatus.toLowerCase()}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save the topic.');
    } finally {
      setSaving(false);
    }
  };

  const selectExtractedTopic = (chapterName: string, topicTitle: string) => {
    setTopicId('');
    setChapter(chapterName);
    setTitle(topicTitle);
    setOrder(selectedCourse?.topics.length ?? 0);
    setContent('');
    setGistSummary('');
    setIsFreePreview(false);
    setVerifiedBy('');
    setStatus('DRAFT');
    setMessage('Extracted topic selected. Save it as a new draft or generate a note.');
  };

  const seedStarterCourses = async () => {
    setSeedingCourses(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content/seed', { method: 'POST' });
      const result = (await response.json()) as {
        summary?: string;
        coursesCreated?: number;
        topicsCreated?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not add starter courses.');
      }
      await loadCourses();
      setMessage(result.summary ?? 'Starter courses added.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add starter courses.');
    } finally {
      setSeedingCourses(false);
    }
  };

  const uploadDiagramImage = async (file: File) => {
    setUploadingDiagram(true);
    setError('');
    setMessage('');
    try {
      const formData = new FormData();
      formData.set('image', file);
      const response = await fetch('/api/admin/media', { method: 'POST', body: formData });
      const result = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !result.url) {
        throw new Error(result.error ?? 'Could not upload diagram image.');
      }
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      const labelTitle = cleanName ? cleanName.slice(0, 60) : 'Uploaded Study Diagram';
      setContent((prev) =>
        `${prev ? `${prev.trimEnd()}\n\n` : ''}\`\`\`diagram
title: ${labelTitle}
discipline: ${selectedCourse?.code || 'Study Note'}
image: ${result.url}
paper: true
caption: Explain what students should notice in this diagram.
labels:
- 1 | Key Part | Describe what this part does | 45,35
\`\`\``
      );
      setMessage('Diagram uploaded and inserted into your note editor. Update the labels and save when ready.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not upload diagram image.');
    } finally {
      setUploadingDiagram(false);
      if (diagramFileRef.current) {
        diagramFileRef.current.value = '';
      }
    }
  };

  const fieldClass = `mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-current ${palette.input}`;

  return (
    <div className="space-y-4">
      {message && <p className={`rounded-xl border p-3 text-sm ${palette.surface} ${palette.accent}`} role="status">{message}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600" role="alert">{error}</p>}

      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-base font-bold">Course library</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>Choose a course and edit an existing topic or start a new draft.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void seedStarterCourses()}
              disabled={seedingCourses}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-60 ${palette.control} ${palette.accent}`}
            >
              {seedingCourses ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />}
              {seedingCourses ? 'Adding…' : 'Add Starter Courses'}
            </button>
            <button type="button" onClick={() => setShowCourseForm((show) => !show)} className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${palette.control}`}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New course
            </button>
          </div>
        </div>

        {showCourseForm && (
          <form onSubmit={createCourse} className={`mt-4 grid gap-3 rounded-xl border p-3 sm:grid-cols-2 ${palette.control}`}>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Course code
              <input required maxLength={40} value={courseCode} onChange={(event) => setCourseCode(event.target.value.toUpperCase())} className={fieldClass} />
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Course title
              <input required maxLength={200} value={courseTitle} onChange={(event) => setCourseTitle(event.target.value)} className={fieldClass} />
            </label>
            <label className={`text-xs font-semibold sm:col-span-2 ${palette.secondary}`}>
              Description
              <input maxLength={2000} value={courseDescription} onChange={(event) => setCourseDescription(event.target.value)} className={fieldClass} />
            </label>
            <button type="submit" disabled={saving} className={`rounded-xl px-4 py-2.5 text-sm font-bold disabled:opacity-60 sm:col-span-2 sm:justify-self-end ${palette.button}`}>
              {saving ? 'Creating…' : 'Create course'}
            </button>
          </form>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Course
            <select
              value={courseId}
              onChange={(event) => {
                setCourseId(event.target.value);
                setTopicId('');
                setExtractedChapters([]);
                setTitle('');
                setChapter('');
                setContent('');
                setGistSummary('');
                setIsFreePreview(false);
                setVerifiedBy('');
                setStatus('DRAFT');
              }}
              className={fieldClass}
            >
              <option value="">Choose course</option>
              {courses.map((course) => <option key={course.id} value={course.id}>{course.code} — {course.title}</option>)}
            </select>
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Existing topic
            <select
              value={topicId}
              onChange={(event) => {
                setTopicId(event.target.value);
                if (!event.target.value) {
                  setTitle('');
                  setChapter('');
                  setOrder(selectedCourse?.topics.length ?? 0);
                  setContent('');
                  setGistSummary('');
                  setIsFreePreview(false);
                  setVerifiedBy('');
                  setStatus('DRAFT');
                }
              }}
              className={fieldClass}
            >
              <option value="">New topic</option>
              {selectedCourse?.topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.chapter} · {topic.title} ({topic.status})
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex items-center gap-2">
          <FileImage className={`h-5 w-5 ${palette.accent}`} aria-hidden="true" />
          <div>
            <h2 className="font-heading text-base font-bold">Extract a table of contents</h2>
            <p className={`mt-0.5 text-xs ${palette.secondary}`}>Upload a clear photo to extract chapter and topic headings.</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(event) => setImage(event.target.files?.[0] ?? null)}
            className="sr-only"
          />
          <button type="button" onClick={() => fileRef.current?.click()} className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${palette.control}`}>
            {image ? image.name : 'Choose image'}
          </button>
          <button type="button" onClick={() => void runTocExtraction()} disabled={!image || extracting} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}>
            {extracting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Extract chapters and topics
          </button>
          <span className={`text-[11px] ${palette.secondary}`}>JPEG, PNG, WebP or GIF · up to 8 MB</span>
        </div>
        {extractedChapters.length > 0 && (
          <div className="mt-4 space-y-3">
            {extractedChapters.map((item, index) => (
              <div key={`${item.chapter}-${index}`} className={`rounded-xl border p-3 ${palette.control}`}>
                <h3 className="text-sm font-bold">{item.chapter}</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.topics.map((topicName) => (
                    <button
                      type="button"
                      key={`${item.chapter}-${topicName}`}
                      onClick={() => selectExtractedTopic(item.chapter, topicName)}
                      className={`rounded-full border px-3 py-1.5 text-xs ${palette.surface} ${palette.secondary}`}
                    >
                      {topicName}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-heading text-base font-bold">{selectedTopic ? 'Edit topic' : 'Create topic draft'}</h2>
            {selectedTopic && <p className={`mt-1 text-xs ${palette.secondary}`}>Version {selectedTopic.version} · {selectedTopic.sizeBytes.toLocaleString()} bytes · {status}</p>}
          </div>
          <button type="button" onClick={() => void generateDraft()} disabled={generating || !selectedCourse || !chapter.trim() || !title.trim()} className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}>
            {generating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            Generate Note Draft
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Chapter
            <input maxLength={200} value={chapter} onChange={(event) => setChapter(event.target.value)} placeholder="Chapter 1: Introduction" className={fieldClass} />
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Topic title
            <input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Enter a topic title" className={fieldClass} />
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Order
            <input type="number" min={0} step={1} value={order} onChange={(event) => setOrder(Number(event.target.value))} className={fieldClass} />
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Verified by
            <input maxLength={120} value={verifiedBy} onChange={(event) => setVerifiedBy(event.target.value)} placeholder="Reviewer name" className={fieldClass} />
          </label>
        </div>

        <label className={`mt-3 flex items-center gap-2 text-sm ${palette.secondary}`}>
          <input
            type="checkbox"
            checked={isFreePreview}
            onChange={(event) => setIsFreePreview(event.target.checked)}
            className={`h-4 w-4 ${isDarkMode ? 'accent-[#22D3EE]' : 'accent-[#0284C7]'}`}
          />
          Free Preview
        </label>

        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`text-xs font-semibold ${palette.secondary}`}>Note content</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={diagramFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  if (chosen) void uploadDiagramImage(chosen);
                }}
                className="sr-only"
              />
              <button
                type="button"
                disabled={uploadingDiagram}
                onClick={() => diagramFileRef.current?.click()}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-60 ${palette.selected} ${palette.accent}`}
              >
                {uploadingDiagram ? (
                  <LoaderCircle className="h-3 w-3 animate-spin" />
                ) : (
                  <ImagePlus className="h-3 w-3" aria-hidden="true" />
                )}
                {uploadingDiagram ? 'Uploading…' : 'Upload Diagram'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setContent((prev) =>
                    `${prev ? `${prev.trimEnd()}\n\n` : ''}\`\`\`diagram
title: Figure 1: Structure & Labels
discipline: Nursing / Engineering
image: https://example.com/diagram.png
paper: true
caption: Explain what students should observe in this diagram.
labels:
- 1 | Main Part | Short explanation of its function | 45,30
- 2 | Secondary Part | Key exam note about this part | 62,65
\`\`\``
                  )
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${palette.control}`}
              >
                + Labeled Diagram
              </button>
              <button
                type="button"
                onClick={() =>
                  setContent((prev) =>
                    `${prev ? `${prev.trimEnd()}\n\n` : ''}\`\`\`flow
title: Process / Pathway
discipline: Clinical / Engineering
direction: vertical
caption: Step-by-step sequence to memorize for exams.
- Step 1 | Initial input or patient assessment | cyan
- Step 2 | Processing, diagnosis, or control action | violet
- Step 3 | Verified output or intervention | positive
\`\`\``
                  )
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${palette.control}`}
              >
                + Flow Diagram
              </button>
              <button
                type="button"
                onClick={() =>
                  setContent((prev) =>
                    `${prev ? `${prev.trimEnd()}\n\n` : ''}\`\`\`svg
<svg viewBox="0 0 320 120" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="35" width="90" height="50" rx="10" fill="none" stroke="#0284C7" stroke-width="2.5"/>
  <text x="65" y="64" text-anchor="middle" fill="#0284C7" font-size="13" font-weight="bold">Input</text>
  <line x1="110" y1="60" x2="195" y2="60" stroke="#7C3AED" stroke-width="2.5"/>
  <rect x="200" y="35" width="95" height="50" rx="10" fill="none" stroke="#7C3AED" stroke-width="2.5"/>
  <text x="247" y="64" text-anchor="middle" fill="#7C3AED" font-size="13" font-weight="bold">Output</text>
</svg>
\`\`\``
                  )
                }
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${palette.control}`}
              >
                + Vector SVG
              </button>
            </div>
          </div>
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={16}
            placeholder="Use ## section headings, callout rules, quiz questions, or insert detailed diagrams above."
            className={`mt-1.5 w-full resize-y rounded-xl border px-3 py-3 font-mono text-xs leading-relaxed ${palette.input}`}
          />
        </div>
        <label className={`mt-3 block text-xs font-semibold ${palette.secondary}`}>
          60-second gist
          <textarea
            value={gistSummary}
            onChange={(event) => setGistSummary(event.target.value)}
            rows={4}
            placeholder="- Key idea one&#10;- Key idea two"
            className={`mt-1.5 w-full resize-y rounded-xl border px-3 py-3 text-sm leading-relaxed ${palette.input}`}
          />
        </label>

        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void saveTopic('DRAFT')} disabled={saving || !courseId || !title.trim() || !chapter.trim()} className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.control}`}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Save as Draft
          </button>
          <button type="button" onClick={() => void saveTopic('PUBLISHED')} disabled={saving || !courseId || !title.trim() || !chapter.trim()} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}>
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Publish
          </button>
          {selectedTopic && (
            <button type="button" onClick={() => void saveTopic('ARCHIVED')} disabled={saving} className="flex items-center gap-2 rounded-xl border border-rose-500/30 px-4 py-2.5 text-xs font-bold text-rose-600 disabled:opacity-50">
              <Archive className="h-4 w-4" aria-hidden="true" />
              Archive
            </button>
          )}
          {saving && <span className={`flex items-center gap-2 text-xs ${palette.secondary}`}><LoaderCircle className="h-4 w-4 animate-spin" /> Saving changes…</span>}
        </div>
      </section>

      {loading && <p className={`flex items-center gap-2 text-xs ${palette.secondary}`}><LoaderCircle className="h-4 w-4 animate-spin" /> Loading course content…</p>}
    </div>
  );
}
