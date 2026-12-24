'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Eye,
  FileImage,
  ImagePlus,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import { LessonBlocks, type LessonLens } from '@/components/Reader/LessonBlocks';
import { QuizPage } from '@/components/Reader/QuizPage';
import { paginateTopic } from '@/lib/reader/paginateTopic';
import {
  DEFAULT_TTS_SETTINGS,
  TTS_MODELS,
  TTS_STYLE_PRESETS,
  TTS_VOICES,
  type TtsModel,
  type TtsSettings,
  type TtsVoice,
} from '@/lib/ttsConfig';

type TopicStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
type DisciplineChoice =
  | 'AUTO'
  | 'MEDICINE_NURSING'
  | 'ENGINEERING'
  | 'MATHEMATICS'
  | 'COMPUTER_SCIENCE'
  | 'LAW'
  | 'ECONOMICS'
  | 'HISTORY_HUMANITIES'
  | 'GENERAL_SCIENCE';
type ProviderChoice = 'AUTO' | 'GROQ' | 'GEMINI';
type PreviewSurface = 'midnight' | 'daylight' | 'paper';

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
  confusionCount?: number;
}

interface SchoolOption {
  id: string;
  shortName: string;
  name: string;
}

interface Course {
  id: string;
  code: string;
  title: string;
  description: string;
  level: string;
  subjectType: string;
  isNational: boolean;
  schoolId?: string | null;
  school?: SchoolOption | null;
  department?: string;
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
  const [schools, setSchools] = useState<SchoolOption[]>([]);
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
  const [newCourseSchoolId, setNewCourseSchoolId] = useState('');
  const [newCourseDept, setNewCourseDept] = useState('');
  const [newCourseLevel, setNewCourseLevel] = useState<'L100' | 'L200' | 'L300' | 'L400'>('L100');
  const [assignSchoolId, setAssignSchoolId] = useState('');
  const [assignDept, setAssignDept] = useState('');
  const [assignLevel, setAssignLevel] = useState<'L100' | 'L200' | 'L300' | 'L400'>('L100');
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [showCourseForm, setShowCourseForm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingDiagram, setUploadingDiagram] = useState(false);
  const [seedingCourses, setSeedingCourses] = useState(false);
  const [deletingAllCourses, setDeletingAllCourses] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [confirmDeleteCourseId, setConfirmDeleteCourseId] = useState<string | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const [confirmDeleteChapter, setConfirmDeleteChapter] = useState<string | null>(null);
  const [deletingChapter, setDeletingChapter] = useState<string | null>(null);
  const [confirmDeleteTopicId, setConfirmDeleteTopicId] = useState<string | null>(null);
  const [deletingTopicId, setDeletingTopicId] = useState<string | null>(null);
  const [discipline, setDiscipline] = useState<DisciplineChoice>('AUTO');
  const [providerPref, setProviderPref] = useState<ProviderChoice>('AUTO');
  const [questionCount, setQuestionCount] = useState<number>(5);
  const [editorMode, setEditorMode] = useState<'edit' | 'preview'>('edit');
  const [previewSurface, setPreviewSurface] = useState<PreviewSurface>(isDarkMode ? 'midnight' : 'paper');
  const [previewLens, setPreviewLens] = useState<LessonLens>('all');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [tocMode, setTocMode] = useState<'scan' | 'manual'>('scan');
  const [manualChapter, setManualChapter] = useState('');
  const [manualTopics, setManualTopics] = useState('');
  const [departments, setDepartments] = useState<string[]>([]);
  const [newDepartmentName, setNewDepartmentName] = useState('');
  const [addingDept, setAddingDept] = useState(false);
  const [ttsSettings, setTtsSettings] = useState<TtsSettings>({ ...DEFAULT_TTS_SETTINGS });
  const [savingTts, setSavingTts] = useState(false);
  const [previewingTts, setPreviewingTts] = useState(false);
  const [playingPreview, setPlayingPreview] = useState(false);
  const [generatingDiagram, setGeneratingDiagram] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    active: boolean;
    label: string;
    done: number;
    total: number;
    skipped: number;
    failed: number;
  } | null>(null);
  const [voicePreload, setVoicePreload] = useState<{
    active: boolean;
    done: number;
    total: number;
    cached: number;
    failed: number;
    label: string;
    allReady: boolean;
  } | null>(null);
  const [mobileStep, setMobileStep] = useState<1 | 2 | 3>(1);
  const [generatingStatus, setGeneratingStatus] = useState('');
  const batchCancelRef = useRef(false);
  const voiceCancelRef = useRef(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const diagramFileRef = useRef<HTMLInputElement>(null);
  const step3Ref = useRef<HTMLElement>(null);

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
      const result = (await response.json()) as {
        courses?: Course[];
        schools?: SchoolOption[];
        error?: string;
      };
      if (!response.ok || !result.courses) throw new Error(result.error ?? 'Could not load course content.');
      setCourses(result.courses);
      if (result.schools) setSchools(result.schools);
      setCourseId((current) => current || result.courses?.[0]?.id || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load course content.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCourses();
    fetch('/api/departments', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { departments?: string[] }) => {
        if (Array.isArray(data.departments)) setDepartments(data.departments);
      })
      .catch(() => {
        // ignore transient error
      });
    fetch('/api/admin/tts', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: { settings?: TtsSettings }) => {
        if (data.settings) setTtsSettings(data.settings);
      })
      .catch(() => {
        // defaults remain active
      });
    return () => {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
    };
  }, [loadCourses]);

  const addDepartment = async () => {
    const clean = newDepartmentName.trim();
    if (clean.length < 2) {
      setError('Enter a department name (at least 2 characters).');
      return;
    }
    setAddingDept(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: clean }),
      });
      const result = (await response.json()) as {
        departments?: string[];
        added?: string;
        error?: string;
      };
      if (!response.ok || !result.departments) {
        throw new Error(result.error ?? 'Could not add department.');
      }
      setDepartments(result.departments);
      if (result.added) {
        if (showCourseForm) setNewCourseDept(result.added);
        if (selectedCourse) setAssignDept(result.added);
      }
      setNewDepartmentName('');
      setMessage(`Department "${result.added ?? clean}" added to dropdowns across Jotta.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not add department.');
    } finally {
      setAddingDept(false);
    }
  };

  const stopVoicePreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPlayingPreview(false);
  };

  const previewSiteVoice = async () => {
    if (playingPreview) {
      stopVoicePreview();
      return;
    }
    setPreviewingTts(true);
    setError('');
    setMessage('');
    try {
      const sampleText =
        'Welcome to Jotta. Today we break down this topic clearly—first the simple idea, then the exact academic definition, and finally what examiners love to test.';
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sampleText,
          voice: ttsSettings.voice,
          model: ttsSettings.model,
          style: ttsSettings.style,
        }),
      });
      const result = (await response.json()) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!response.ok || !result.audioBase64) {
        throw new Error(result.error ?? 'Could not generate voice preview.');
      }
      stopVoicePreview();
      const audio = new Audio(`data:${result.mimeType || 'audio/wav'};base64,${result.audioBase64}`);
      audio.onended = () => {
        setPlayingPreview(false);
        previewAudioRef.current = null;
      };
      audio.onerror = () => {
        setPlayingPreview(false);
        previewAudioRef.current = null;
      };
      previewAudioRef.current = audio;
      setPlayingPreview(true);
      await audio.play();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not play voice preview.');
    } finally {
      setPreviewingTts(false);
    }
  };

  const saveSiteVoice = async () => {
    setSavingTts(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/tts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ttsSettings),
      });
      const result = (await response.json()) as { settings?: TtsSettings; error?: string };
      if (!response.ok || !result.settings) {
        throw new Error(result.error ?? 'Could not save site voice.');
      }
      setTtsSettings(result.settings);
      setMessage(`Site voice saved: ${result.settings.voice} (${result.settings.model}).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save site voice.');
    } finally {
      setSavingTts(false);
    }
  };

  useEffect(() => {
    if (!selectedCourse) {
      setAssignSchoolId('');
      setAssignDept('');
      setAssignLevel('L100');
      return;
    }
    setAssignSchoolId(selectedCourse.isNational ? '' : selectedCourse.schoolId ?? '');
    setAssignDept(selectedCourse.department ?? '');
    const lvl = selectedCourse.level;
    setAssignLevel(
      lvl === 'L200' || lvl === 'L300' || lvl === 'L400' ? lvl : 'L100'
    );
  }, [selectedCourse]);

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

  const readJsonSafe = async <T,>(response: Response, fallback: string): Promise<T> => {
    const text = await response.text();
    try {
      return JSON.parse(text) as T;
    } catch {
      if (response.status === 413) {
        throw new Error('Image is too large for the server. Try a smaller photo or switch to Type Manually.');
      }
      if (response.status === 504) {
        throw new Error('The AI request timed out. Please try again with a clearer, cropped image.');
      }
      throw new Error(
        text.trim().length > 0 && text.trim().length < 180
          ? text.trim()
          : fallback
      );
    }
  };

  const generateDeepTopicDraft = async (
    params: {
      courseCode: string;
      courseTitle: string;
      chapter: string;
      topicTitle: string;
      specialInstructions: string | null;
      discipline: DisciplineChoice;
      providerPreference: ProviderChoice;
      questionCount: number;
    },
    callbacks?: {
      onStatus?: (msg: string) => void;
      onPartial?: (partialContent: string, gistSummary: string) => void;
    }
  ): Promise<{
    content: string;
    gistSummary: string;
    provider: string;
    discipline: string;
  }> => {
    callbacks?.onStatus?.('Pass 1: Planning beginner lecture blueprint & analogy…');
    const bpRes = await fetch('/api/admin/ai-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'GENERATE_BLUEPRINT', ...params }),
    });
    const bp = await readJsonSafe<{
      openingMarkdown?: string;
      sections?: Array<{
        title: string;
        goal: string;
        termsToIntroduceFromZero: string[];
        includeWorkedSteps: boolean;
        includeFadedPractice: boolean;
        includeQuickCheck: boolean;
        includePauseAndWhy: boolean;
      }>;
      gistSummary?: string;
      provider?: string;
      discipline?: string;
      error?: string;
    }>(bpRes, 'Could not plan the lecture blueprint.');

    if (!bpRes.ok || !bp.openingMarkdown || !Array.isArray(bp.sections) || bp.sections.length === 0) {
      throw new Error(bp.error ?? 'Could not plan the lecture blueprint.');
    }

    const parts: string[] = [bp.openingMarkdown.trim()];
    const gist = bp.gistSummary?.trim() || '';
    callbacks?.onPartial?.(parts.join('\n\n'), gist);

    const summaries: string[] = [];
    const totalSections = bp.sections.length;
    let lastProvider = bp.provider ?? 'AI';

    for (let idx = 0; idx < totalSections; idx += 1) {
      const sec = bp.sections[idx];
      callbacks?.onStatus?.(
        `Pass 2 (${idx + 1}/${totalSections}): Lecturing "${sec.title.slice(0, 36)}"…`
      );
      const secRes = await fetch('/api/admin/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'GENERATE_SECTION',
          ...params,
          section: sec,
          sectionIndex: idx,
          totalSections,
          priorSummary: summaries.join(' '),
        }),
      });
      const secData = await readJsonSafe<{
        markdown?: string;
        sectionSummary?: string;
        provider?: string;
        error?: string;
      }>(secRes, `Could not generate section ${idx + 1}.`);
      if (!secRes.ok || !secData.markdown) {
        throw new Error(secData.error ?? `Could not generate section ${idx + 1}.`);
      }
      parts.push(secData.markdown.trim());
      if (secData.sectionSummary) summaries.push(secData.sectionSummary.trim());
      if (secData.provider) lastProvider = secData.provider;
      callbacks?.onPartial?.(parts.join('\n\n'), gist);
    }

    callbacks?.onStatus?.('Pass 3: Writing Explain It Back & practice quiz…');
    const quizRes = await fetch('/api/admin/ai-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'GENERATE_QUIZ',
        ...params,
        sectionSummaries: summaries,
      }),
    });
    const quizData = await readJsonSafe<{
      markdown?: string;
      provider?: string;
      error?: string;
    }>(quizRes, 'Could not write practice questions.');
    if (!quizRes.ok || !quizData.markdown) {
      throw new Error(quizData.error ?? 'Could not write practice questions.');
    }
    parts.push(quizData.markdown.trim());

    return {
      content: parts.join('\n\n'),
      gistSummary: gist,
      provider: quizData.provider ?? lastProvider,
      discipline: bp.discipline ?? params.discipline,
    };
  };

  const compressImageForToc = async (file: File): Promise<File> => {
    if (file.type === 'image/gif' || file.size < 450_000) return file;
    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1600;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const scale = maxDim / Math.max(width, height);
            width = Math.round(width * scale);
            height = Math.round(height * scale);
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(objectUrl);
            resolve(file);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(objectUrl);
              if (!blob) {
                resolve(file);
                return;
              }
              const baseName = file.name.replace(/\.[^/.]+$/, '') || 'toc';
              resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
            },
            'image/jpeg',
            0.82
          );
        } catch {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      };
      img.src = objectUrl;
    });
  };

  const runTocExtraction = async () => {
    if (!image) {
      setError('Choose a textbook table-of-contents image first.');
      return;
    }
    setExtracting(true);
    setError('');
    setMessage('');
    try {
      const optimized = await compressImageForToc(image);
      const formData = new FormData();
      formData.set('mode', 'EXTRACT_TOC');
      formData.set('image', optimized);
      if (selectedCourse) formData.set('courseCode', selectedCourse.code);
      const response = await fetch('/api/admin/ai-generate', { method: 'POST', body: formData });
      const result = await readJsonSafe<{ chapters?: ExtractedChapter[]; error?: string }>(
        response,
        'Could not extract the table of contents. You can switch to Type Manually instead.'
      );
      if (!response.ok || !result.chapters) {
        throw new Error(result.error ?? 'Could not extract the table of contents.');
      }
      setExtractedChapters(result.chapters);
      setMessage(`Extracted ${result.chapters.length} chapter${result.chapters.length === 1 ? '' : 's'}. Tap a topic below to open it in Step 3.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not extract the table of contents.');
    } finally {
      setExtracting(false);
    }
  };

  const addManualChapterTopics = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanChapter = manualChapter.trim();
    const cleanTopics = manualTopics
      .split(/\r?\n|,/)
      .map((item) => item.trim())
      .filter(Boolean);

    if (!cleanChapter || cleanTopics.length === 0) {
      setError('Enter a chapter heading and at least one topic title.');
      return;
    }

    setError('');
    setExtractedChapters((prev) => {
      const existingIdx = prev.findIndex(
        (entry) => entry.chapter.toLowerCase() === cleanChapter.toLowerCase()
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        const existingSet = new Set(next[existingIdx].topics.map((t) => t.toLowerCase()));
        const merged = [
          ...next[existingIdx].topics,
          ...cleanTopics.filter((t) => !existingSet.has(t.toLowerCase())),
        ];
        next[existingIdx] = { ...next[existingIdx], topics: merged };
        return next;
      }
      return [...prev, { chapter: cleanChapter, topics: cleanTopics }];
    });

    selectExtractedTopic(cleanChapter, cleanTopics[0]);
    setManualTopics('');
    setMobileStep(3);
    setMessage(
      cleanTopics.length === 1
        ? `Added "${cleanTopics[0]}" under ${cleanChapter}. Ready to generate or write in Step 3.`
        : `Added ${cleanTopics.length} topics under ${cleanChapter}. "${cleanTopics[0]}" is selected in Step 3.`
    );
    step3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const generateDraft = async () => {
    if (!selectedCourse || !chapter.trim() || !title.trim()) {
      setError('Select a course and provide a chapter and topic title before generating.');
      return;
    }
    setGenerating(true);
    setGeneratingStatus('Starting 2-Pass lecture builder…');
    setError('');
    setMessage('');
    try {
      const result = await generateDeepTopicDraft(
        {
          courseCode: selectedCourse.code,
          courseTitle: selectedCourse.title,
          chapter,
          topicTitle: title,
          specialInstructions: selectedCourse.specialInstructions,
          discipline,
          providerPreference: providerPref,
          questionCount,
        },
        {
          onStatus: (statusText) => setGeneratingStatus(statusText),
          onPartial: (partialContent, partialGist) => {
            setContent(partialContent);
            if (partialGist) setGistSummary(partialGist);
          },
        }
      );
      setContent(result.content);
      setGistSummary(result.gistSummary);
      setStatus('DRAFT');
      setMessage(
        `Deep lecture draft generated with ${result.provider} (${result.discipline.replace('_', ' ')}). Switch to Live Preview to inspect it before publishing.`
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate the note draft.');
    } finally {
      setGenerating(false);
      setGeneratingStatus('');
    }
  };

  const createCourse = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanCode = courseCode.trim().toUpperCase();
    const cleanTitle = courseTitle.trim();
    if (!cleanCode || !cleanTitle) {
      setError('Enter both a course code and course title.');
      return;
    }
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'COURSE',
          code: cleanCode,
          title: cleanTitle,
          description: courseDescription.trim(),
          level: newCourseLevel,
          isNational: !newCourseSchoolId,
          schoolId: newCourseSchoolId || null,
          department: newCourseDept.trim(),
        }),
      });
      const result = await readJsonSafe<{ course?: Course; error?: string }>(
        response,
        'Could not create the course.'
      );
      if (!response.ok || !result.course) throw new Error(result.error ?? 'Could not create the course.');
      const created = result.course;
      setCourses((prev) =>
        [...prev, { ...created, topics: created.topics ?? [] }].sort((a, b) =>
          a.code.localeCompare(b.code)
        )
      );
      setCourseId(created.id);
      setTopicId('');
      setCourseCode('');
      setCourseTitle('');
      setCourseDescription('');
      setNewCourseSchoolId('');
      setNewCourseDept('');
      setNewCourseLevel('L100');
      setShowCourseForm(false);
      await loadCourses();
      setMessage(`Course ${created.code} created.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create the course.');
    } finally {
      setSaving(false);
    }
  };

  const saveCourseAssignment = async () => {
    if (!selectedCourse) return;
    setSavingAssignment(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'COURSE',
          courseId: selectedCourse.id,
          isNational: !assignSchoolId,
          schoolId: assignSchoolId || null,
          department: assignDept.trim(),
          level: assignLevel,
        }),
      });
      const result = (await response.json()) as { course?: Course; error?: string };
      if (!response.ok || !result.course) {
        throw new Error(result.error ?? 'Could not save school & department assignment.');
      }
      await loadCourses();
      const targetLabel = !assignSchoolId
        ? 'All Universities (National)'
        : `${result.course.school?.shortName ?? 'Selected school'}${assignDept.trim() ? ` · ${assignDept.trim()}` : ''}`;
      setMessage(`${selectedCourse.code} assigned to ${targetLabel} (${assignLevel.replace(/^L/, '')}L).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save assignment.');
    } finally {
      setSavingAssignment(false);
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

  const preloadTopicVoice = async (publishAfter: boolean) => {
    if (!courseId || !title.trim() || !chapter.trim()) {
      setError('Choose a course and provide a chapter and topic title.');
      return;
    }
    if (!content.trim()) {
      if (publishAfter) await saveTopic('PUBLISHED');
      return;
    }

    voiceCancelRef.current = false;
    setError('');
    setMessage('');
    setVoicePreload({
      active: true,
      done: 0,
      total: 0,
      cached: 0,
      failed: 0,
      label: 'Checking audio cache for pages…',
      allReady: false,
    });

    try {
      const inspectRes = await fetch('/api/admin/tts/prewarm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'inspect',
          title: title.trim(),
          content,
          gistSummary: gistSummary || null,
        }),
      });
      const inspectData = (await inspectRes.json()) as {
        chunks?: Array<{
          pageIndex: number;
          pageNumber: number;
          title: string;
          text: string;
          alreadyCached: boolean;
        }>;
        error?: string;
      };
      if (!inspectRes.ok || !Array.isArray(inspectData.chunks)) {
        throw new Error(inspectData.error ?? 'Could not inspect pages for voice preloading.');
      }

      const chunks = inspectData.chunks;
      if (chunks.length === 0) {
        setVoicePreload({
          active: false,
          done: 0,
          total: 0,
          cached: 0,
          failed: 0,
          label: 'No spoken pages found.',
          allReady: true,
        });
        if (publishAfter) await saveTopic('PUBLISHED');
        return;
      }

      let done = chunks.filter((c) => c.alreadyCached).length;
      let cached = done;
      let failed = 0;

      for (const chunk of chunks) {
        if (voiceCancelRef.current) {
          setVoicePreload({
            active: false,
            done,
            total: chunks.length,
            cached,
            failed,
            label: `Stopped at ${done}/${chunks.length} pages.`,
            allReady: false,
          });
          return;
        }

        if (chunk.alreadyCached) {
          setVoicePreload({
            active: true,
            done,
            total: chunks.length,
            cached,
            failed,
            label: `Page ${chunk.pageNumber} already cached (${done}/${chunks.length})`,
            allReady: false,
          });
          continue;
        }

        setVoicePreload({
          active: true,
          done,
          total: chunks.length,
          cached,
          failed,
          label: `Preloading voice for page ${chunk.pageNumber}: ${chunk.title.slice(0, 32)}…`,
          allReady: false,
        });

        try {
          const warmRes = await fetch('/api/admin/tts/prewarm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'warm', text: chunk.text }),
          });
          if (!warmRes.ok) {
            failed += 1;
          } else {
            cached += 1;
          }
        } catch {
          failed += 1;
        }
        done += 1;
        setVoicePreload({
          active: true,
          done,
          total: chunks.length,
          cached,
          failed,
          label: `Preloaded ${cached}/${chunks.length} pages…`,
          allReady: false,
        });
      }

      const allReady = failed === 0;
      setVoicePreload({
        active: false,
        done: chunks.length,
        total: chunks.length,
        cached,
        failed,
        label: allReady
          ? `Voice ready for all ${chunks.length} pages — instant playback for students.`
          : `Preloaded ${cached}/${chunks.length} pages (${failed} skipped).`,
        allReady,
      });

      if (publishAfter) {
        await saveTopic('PUBLISHED');
        setMessage(
          allReady
            ? `Published with voice audio preloaded for all ${chunks.length} pages.`
            : `Published. Voice audio preloaded for ${cached}/${chunks.length} pages (${failed} will fall back).`
        );
      } else {
        setMessage(
          allReady
            ? `All ${chunks.length} page voice clips are preloaded and ready.`
            : `Preloaded ${cached}/${chunks.length} voice clips (${failed} failed).`
        );
      }
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : 'Voice preload failed.';
      setVoicePreload({
        active: false,
        done: 0,
        total: 0,
        cached: 0,
        failed: 1,
        label: msg,
        allReady: false,
      });
      if (publishAfter) {
        await saveTopic('PUBLISHED');
        setMessage(`Published text immediately. Note: voice preload skipped (${msg}).`);
      } else {
        setError(msg);
      }
    }
  };

  const stopPreloadAndPublishText = async () => {
    voiceCancelRef.current = true;
    await saveTopic('PUBLISHED');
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

  const deleteAllCourses = async () => {
    setDeletingAllCourses(true);
    setConfirmDeleteAll(false);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'DELETE_ALL_COURSES' }),
      });
      const result = (await response.json()) as {
        summary?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not delete courses.');
      }
      setCourses([]);
      setCourseId('');
      setTopicId('');
      setExtractedChapters([]);
      setTitle('');
      setChapter('');
      setOrder(0);
      setContent('');
      setGistSummary('');
      setIsFreePreview(false);
      setVerifiedBy('');
      setStatus('DRAFT');
      await loadCourses();
      setMessage(result.summary ?? 'All courses and written topics deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete courses.');
    } finally {
      setDeletingAllCourses(false);
    }
  };

  const resetTopicEditor = () => {
    setTopicId('');
    setTitle('');
    setChapter('');
    setOrder(0);
    setContent('');
    setGistSummary('');
    setIsFreePreview(false);
    setVerifiedBy('');
    setStatus('DRAFT');
  };

  const deleteCourse = async (target: Course) => {
    setDeletingCourseId(target.id);
    setConfirmDeleteCourseId(null);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: target.id }),
      });
      const result = await readJsonSafe<{ ok?: boolean; topicsDeleted?: number; error?: string }>(
        response,
        'Could not delete that course.'
      );
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not delete that course.');
      }
      const remaining = courses.filter((c) => c.id !== target.id);
      setCourses(remaining);
      if (courseId === target.id) {
        setCourseId(remaining[0]?.id ?? '');
        setExtractedChapters([]);
        resetTopicEditor();
      }
      setMessage(
        `Deleted ${target.code}${target.topics.length > 0 ? ` and ${target.topics.length} chapter item${target.topics.length === 1 ? '' : 's'}` : ''}.`
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete that course.');
    } finally {
      setDeletingCourseId(null);
    }
  };

  const deleteTopic = async (targetTopic: Topic) => {
    setDeletingTopicId(targetTopic.id);
    setConfirmDeleteTopicId(null);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topicId: targetTopic.id }),
      });
      const result = await readJsonSafe<{ ok?: boolean; error?: string }>(
        response,
        'Could not delete that chapter/topic.'
      );
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not delete that chapter/topic.');
      }
      setCourses((prev) =>
        prev.map((c) =>
          c.id === targetTopic.courseId
            ? { ...c, topics: c.topics.filter((t) => t.id !== targetTopic.id) }
            : c
        )
      );
      if (topicId === targetTopic.id) {
        resetTopicEditor();
      }
      setMessage(`Deleted "${targetTopic.title}".`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete that chapter/topic.');
    } finally {
      setDeletingTopicId(null);
    }
  };

  const deleteChapter = async (targetCourseId: string, chapterName: string) => {
    setDeletingChapter(chapterName);
    setConfirmDeleteChapter(null);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/content', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ courseId: targetCourseId, chapter: chapterName }),
      });
      const result = await readJsonSafe<{ ok?: boolean; topicsDeleted?: number; error?: string }>(
        response,
        'Could not delete that chapter.'
      );
      if (!response.ok) {
        throw new Error(result.error ?? 'Could not delete that chapter.');
      }
      const deletedTopicIds = new Set(
        (courses.find((c) => c.id === targetCourseId)?.topics ?? [])
          .filter((t) => t.chapter === chapterName)
          .map((t) => t.id)
      );
      setCourses((prev) =>
        prev.map((c) =>
          c.id === targetCourseId
            ? { ...c, topics: c.topics.filter((t) => t.chapter !== chapterName) }
            : c
        )
      );
      if (deletedTopicIds.has(topicId)) {
        resetTopicEditor();
      }
      const count = result.topicsDeleted ?? deletedTopicIds.size;
      setMessage(`Deleted chapter "${chapterName}" (${count} item${count === 1 ? '' : 's'}).`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete that chapter.');
    } finally {
      setDeletingChapter(null);
    }
  };

  const chapterGroups = useMemo(() => {
    if (!selectedCourse) return [];
    const map = new Map<string, Topic[]>();
    for (const topic of selectedCourse.topics) {
      const key = topic.chapter?.trim() || 'General';
      const list = map.get(key) ?? [];
      list.push(topic);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([chapterName, topics]) => ({
      chapter: chapterName,
      topics,
    }));
  }, [selectedCourse]);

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

  const generateDiagramForNote = async () => {
    if (!selectedCourse || !title.trim()) {
      setError('Select a course and enter a topic title before generating a color diagram.');
      return;
    }
    setGeneratingDiagram(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/ai-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'GENERATE_DIAGRAM',
          courseCode: selectedCourse.code,
          courseTitle: selectedCourse.title,
          chapter: chapter.trim(),
          topicTitle: title.trim(),
          existingContent: content,
        }),
      });
      const result = await readJsonSafe<{ svgBlock?: string; error?: string }>(
        response,
        'Could not generate a color diagram.'
      );
      if (!response.ok || !result.svgBlock) {
        throw new Error(result.error ?? 'Could not generate a color diagram.');
      }
      const nextBlock = result.svgBlock.trim();
      setContent((prev) => {
        if (/```svg[\s\S]*?```/i.test(prev)) {
          return prev.replace(/```svg[\s\S]*?```/i, nextBlock);
        }
        const flowEnd = prev.match(/```flow[\s\S]*?```/i);
        if (flowEnd && flowEnd.index !== undefined) {
          const insertAt = flowEnd.index + flowEnd[0].length;
          return `${prev.slice(0, insertAt)}\n\n${nextBlock}\n\n${prev.slice(insertAt).trimStart()}`;
        }
        return prev ? `${nextBlock}\n\n${prev}` : nextBlock;
      });
      setMessage('Color SVG diagram added to your note editor. Switch to Live Preview to inspect it.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not generate a color diagram.');
    } finally {
      setGeneratingDiagram(false);
    }
  };

  const runBatchGenerate = async (items: Array<{ chapter: string; topicTitle: string }>) => {
    if (!selectedCourse) {
      setError('Choose a course in Step 1 before batch generating topics.');
      return;
    }
    const existingSet = new Set(selectedCourse.topics.map((t) => t.title.trim().toLowerCase()));
    const pending = items.filter((item) => !existingSet.has(item.topicTitle.trim().toLowerCase()));
    const skippedCount = items.length - pending.length;

    if (pending.length === 0) {
      setMessage(`All ${items.length} topics in this selection already exist in ${selectedCourse.code}.`);
      return;
    }

    batchCancelRef.current = false;
    setError('');
    setMessage('');
    let done = 0;
    let failed = 0;
    let nextOrder = selectedCourse.topics.length;

    setBatchProgress({
      active: true,
      label: pending[0].topicTitle,
      done: 0,
      total: pending.length,
      skipped: skippedCount,
      failed: 0,
    });

    for (const item of pending) {
      if (batchCancelRef.current) break;
      setBatchProgress({
        active: true,
        label: item.topicTitle,
        done,
        total: pending.length,
        skipped: skippedCount,
        failed,
      });

      try {
        const draft = await generateDeepTopicDraft({
          courseCode: selectedCourse.code,
          courseTitle: selectedCourse.title,
          chapter: item.chapter,
          topicTitle: item.topicTitle,
          specialInstructions: selectedCourse.specialInstructions,
          discipline,
          providerPreference: providerPref,
          questionCount,
        });

        const saveRes = await fetch('/api/admin/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'TOPIC',
            courseId: selectedCourse.id,
            title: item.topicTitle,
            chapter: item.chapter,
            order: nextOrder,
            content: draft.content,
            gistSummary: draft.gistSummary,
            isFreePreview: false,
            status: 'DRAFT',
            verifiedBy: null,
          }),
        });
        if (!saveRes.ok) {
          throw new Error('Could not save generated draft.');
        }
        done += 1;
        nextOrder += 1;
      } catch {
        failed += 1;
      }
    }

    const stopped = batchCancelRef.current;
    setBatchProgress({
      active: false,
      label: stopped ? 'Stopped' : 'Complete',
      done,
      total: pending.length,
      skipped: skippedCount,
      failed,
    });
    await loadCourses();
    setMessage(
      `Batch ${stopped ? 'stopped' : 'finished'}: ${done} draft${done === 1 ? '' : 's'} created${
        skippedCount > 0 ? `, ${skippedCount} skipped (already existed)` : ''
      }${failed > 0 ? `, ${failed} failed` : ''}.`
    );
  };

  const fieldClass = `mt-1.5 w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:border-current ${palette.input}`;

  return (
    <div className="space-y-4">
      {message && <p className={`rounded-xl border p-3 text-sm ${palette.surface} ${palette.accent}`} role="status">{message}</p>}
      {error && <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600" role="alert">{error}</p>}

      {/* Compact stepped wizard bar on mobile screens (< lg) */}
      <nav
        aria-label="Content studio steps"
        className={`grid grid-cols-3 gap-1.5 rounded-2xl border p-1.5 lg:hidden ${palette.surface}`}
      >
        {(
          [
            { id: 1 as const, label: '1. Course' },
            { id: 2 as const, label: '2. Topics' },
            { id: 3 as const, label: '3. Publish' },
          ]
        ).map((step) => (
          <button
            key={step.id}
            type="button"
            onClick={() => setMobileStep(step.id)}
            aria-current={mobileStep === step.id ? 'step' : undefined}
            className={`min-h-[38px] rounded-xl px-2 py-1.5 text-xs font-bold transition-colors ${
              mobileStep === step.id ? palette.button : `${palette.control} ${palette.secondary}`
            }`}
          >
            {step.label}
          </button>
        ))}
      </nav>

      <section className={`${mobileStep === 1 ? 'block' : 'hidden lg:block'} rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className={`text-[10.5px] font-extrabold uppercase tracking-wider ${palette.accent}`}>Step 1 · Course &amp; School</p>
            <h2 className="mt-0.5 font-heading text-base font-bold">Course library</h2>
            <p className={`mt-1 text-xs ${palette.secondary}`}>Pick a course, assign it to a school &amp; department (or keep it open for all schools), then choose or add a topic.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {courses.length > 0 &&
              (confirmDeleteAll ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deletingAllCourses}
                    onClick={() => void deleteAllCourses()}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-500 disabled:opacity-60"
                  >
                    {deletingAllCourses ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {deletingAllCourses ? 'Deleting…' : `Confirm Wipe (${courses.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-bold ${palette.control} ${palette.secondary}`}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={deletingAllCourses}
                  onClick={() => setConfirmDeleteAll(true)}
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 py-2 text-xs font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete All Courses
                </button>
              ))}
            <button
              type="button"
              onClick={() => void seedStarterCourses()}
              disabled={seedingCourses || deletingAllCourses}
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
              <input required maxLength={40} value={courseCode} onChange={(event) => setCourseCode(event.target.value.toUpperCase())} placeholder="e.g. MEE 202" className={fieldClass} />
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Course title
              <input required maxLength={200} value={courseTitle} onChange={(event) => setCourseTitle(event.target.value)} placeholder="e.g. Strength of Materials" className={fieldClass} />
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              School
              <select value={newCourseSchoolId} onChange={(event) => setNewCourseSchoolId(event.target.value)} className={fieldClass}>
                <option value="">All Universities (National)</option>
                {schools.map((school) => (
                  <option key={school.id} value={school.id}>
                    {school.shortName} — {school.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Department (optional)
              <select
                value={newCourseDept}
                onChange={(event) => setNewCourseDept(event.target.value)}
                className={fieldClass}
              >
                <option value="">All Departments (General)</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Level
              <select value={newCourseLevel} onChange={(event) => setNewCourseLevel(event.target.value as 'L100' | 'L200' | 'L300' | 'L400')} className={fieldClass}>
                <option value="L100">100 Level</option>
                <option value="L200">200 Level</option>
                <option value="L300">300 Level</option>
                <option value="L400">400 Level</option>
              </select>
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Short description
              <input maxLength={2000} value={courseDescription} onChange={(event) => setCourseDescription(event.target.value)} placeholder="What this course covers" className={fieldClass} />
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
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} — {course.title} ({course.isNational ? 'All Schools' : course.school?.shortName ?? 'School'})
                </option>
              ))}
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
                  {topic.chapter} · {topic.title} ({topic.status}){topic.confusionCount ? ` · ${topic.confusionCount} asks` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* School / Department / Level assignment + Delete single course */}
        {selectedCourse && (
          <div className="mt-4 space-y-3">
            <div className={`grid gap-3 rounded-xl border p-3 sm:grid-cols-[1.2fr_1.2fr_0.8fr_auto] sm:items-end ${palette.control}`}>
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Assigned school
                <select value={assignSchoolId} onChange={(e) => setAssignSchoolId(e.target.value)} className={fieldClass}>
                  <option value="">All Universities (National)</option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.shortName} — {school.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Department
                <select value={assignDept} onChange={(e) => setAssignDept(e.target.value)} className={fieldClass}>
                  <option value="">All Departments (General)</option>
                  {assignDept &&
                    !departments.some((d) => d.toLowerCase() === assignDept.toLowerCase()) && (
                      <option value={assignDept}>{assignDept}</option>
                    )}
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </label>
              <label className={`text-xs font-semibold ${palette.secondary}`}>
                Level
                <select value={assignLevel} onChange={(e) => setAssignLevel(e.target.value as 'L100' | 'L200' | 'L300' | 'L400')} className={fieldClass}>
                  <option value="L100">100L</option>
                  <option value="L200">200L</option>
                  <option value="L300">300L</option>
                  <option value="L400">400L</option>
                </select>
              </label>
              <button
                type="button"
                disabled={savingAssignment}
                onClick={() => void saveCourseAssignment()}
                className={`min-h-[42px] rounded-xl px-3.5 text-xs font-bold disabled:opacity-60 ${palette.button}`}
              >
                {savingAssignment ? 'Saving…' : 'Save School/Dept'}
              </button>
            </div>

            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${palette.control}`}>
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  {selectedCourse.code} — {selectedCourse.title}
                </p>
                <p className={`mt-0.5 text-[11px] ${palette.secondary}`}>
                  {chapterGroups.length} {chapterGroups.length === 1 ? 'chapter' : 'chapters'} · {selectedCourse.topics.length} {selectedCourse.topics.length === 1 ? 'topic' : 'topics'}
                </p>
              </div>
              {confirmDeleteCourseId === selectedCourse.id ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deletingCourseId === selectedCourse.id}
                    onClick={() => void deleteCourse(selectedCourse)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-3 text-xs font-bold text-rose-500 disabled:opacity-60"
                  >
                    {deletingCourseId === selectedCourse.id ? (
                      <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {deletingCourseId === selectedCourse.id
                      ? 'Deleting…'
                      : `Delete ${selectedCourse.code}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteCourseId(null)}
                    className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-bold ${palette.surface} ${palette.secondary}`}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(deletingCourseId)}
                  onClick={() => setConfirmDeleteCourseId(selectedCourse.id)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-rose-500/35 px-3 text-xs font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete Course
                </button>
              )}
            </div>

            {chapterGroups.length > 0 && (
              <div className="space-y-2">
                {chapterGroups.map((group) => (
                  <div
                    key={group.chapter}
                    className={`rounded-xl border p-3 ${palette.control}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold">
                        {group.chapter}{' '}
                        <span className={`font-normal ${palette.secondary}`}>
                          ({group.topics.length})
                        </span>
                      </p>
                      {confirmDeleteChapter === group.chapter ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingChapter === group.chapter}
                            onClick={() => void deleteChapter(selectedCourse.id, group.chapter)}
                            className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2.5 text-[11px] font-bold text-rose-500 disabled:opacity-60"
                          >
                            {deletingChapter === group.chapter ? (
                              <LoaderCircle className="h-3 w-3 animate-spin" />
                            ) : (
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            )}
                            Confirm Delete Chapter
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteChapter(null)}
                            className={`min-h-[30px] rounded-lg border px-2 text-[11px] font-bold ${palette.surface} ${palette.secondary}`}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(deletingChapter)}
                          onClick={() => setConfirmDeleteChapter(group.chapter)}
                          className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-rose-500/30 px-2.5 text-[11px] font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-60"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Delete Chapter
                        </button>
                      )}
                    </div>

                    <ul className="mt-2 space-y-1.5">
                      {group.topics.map((topic) => (
                        <li
                          key={topic.id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${palette.surface} ${
                            topicId === topic.id ? palette.selected : ''
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setTopicId(topic.id);
                              setMobileStep(3);
                              step3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <p className="truncate text-xs font-semibold">{topic.title}</p>
                            <p className={`text-[10.5px] ${palette.secondary}`}>
                              {topic.status} · v{topic.version}
                            </p>
                          </button>

                          {confirmDeleteTopicId === topic.id ? (
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingTopicId === topic.id}
                                onClick={() => void deleteTopic(topic)}
                                className="inline-flex min-h-[28px] items-center gap-1 rounded-md border border-rose-500/50 bg-rose-500/15 px-2 text-[11px] font-bold text-rose-500 disabled:opacity-60"
                              >
                                {deletingTopicId === topic.id ? (
                                  <LoaderCircle className="h-3 w-3 animate-spin" />
                                ) : (
                                  'Delete'
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteTopicId(null)}
                                className={`min-h-[28px] rounded-md border px-2 text-[11px] font-bold ${palette.control} ${palette.secondary}`}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`Delete ${topic.title}`}
                              disabled={Boolean(deletingTopicId)}
                              onClick={() => setConfirmDeleteTopicId(topic.id)}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-rose-500/25 text-rose-500 hover:bg-rose-500/10 disabled:opacity-60"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Shared Department List Manager */}
        <div className={`mt-3 flex flex-wrap items-center gap-2 rounded-xl border p-2.5 ${palette.control}`}>
          <span className={`text-[11px] font-bold ${palette.secondary}`}>
            Missing a department? Add it once to update every dropdown (Admin &amp; Onboarding):
          </span>
          <input
            maxLength={80}
            value={newDepartmentName}
            onChange={(event) => setNewDepartmentName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void addDepartment();
              }
            }}
            placeholder="e.g. Estate Management"
            className={`min-w-[180px] flex-1 rounded-lg border px-2.5 py-1.5 text-xs outline-none ${palette.input}`}
          />
          <button
            type="button"
            disabled={addingDept || newDepartmentName.trim().length < 2}
            onClick={() => void addDepartment()}
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}
          >
            {addingDept ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            Add Dept
          </button>
        </div>
        <div className="mt-4 flex justify-end lg:hidden">
          <button
            type="button"
            onClick={() => setMobileStep(2)}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${palette.button}`}
          >
            Next: Add Topics →
          </button>
        </div>
      </section>

      <section className={`${mobileStep === 2 ? 'block' : 'hidden lg:block'} rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileImage className={`h-5 w-5 shrink-0 ${palette.accent}`} aria-hidden="true" />
            <div>
              <p className={`text-[10.5px] font-extrabold uppercase tracking-wider ${palette.accent}`}>Step 2 · Add Chapters &amp; Topics</p>
              <h2 className="mt-0.5 font-heading text-base font-bold">Scan table of contents or type manually</h2>
              <p className={`mt-0.5 text-xs ${palette.secondary}`}>Upload a clear photo (auto-resized for fast upload) or type your chapter and topic titles directly.</p>
            </div>
          </div>

          <div className={`flex shrink-0 items-center rounded-xl border p-0.5 ${palette.control}`}>
            <button
              type="button"
              onClick={() => setTocMode('scan')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                tocMode === 'scan' ? `${palette.button}` : palette.secondary
              }`}
            >
              Scan Photo
            </button>
            <button
              type="button"
              onClick={() => setTocMode('manual')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                tocMode === 'manual' ? `${palette.button}` : palette.secondary
              }`}
            >
              Type Manually
            </button>
          </div>
        </div>

        {tocMode === 'scan' ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={(event) => setImage(event.target.files?.[0] ?? null)}
              className="sr-only"
            />
            <button type="button" onClick={() => fileRef.current?.click()} className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${palette.control}`}>
              {image ? image.name : 'Choose image'}
            </button>
            <button type="button" onClick={() => void runTocExtraction()} disabled={!image || extracting} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}>
              {extracting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {extracting ? 'Extracting…' : 'Extract chapters and topics'}
            </button>
            <span className={`text-[11px] ${palette.secondary}`}>Auto-compressed before upload · JPEG, PNG, WebP, HEIC</span>
          </div>
        ) : (
          <form onSubmit={addManualChapterTopics} className={`mt-3 grid gap-3 rounded-xl border p-3 ${palette.control}`}>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Chapter
              <input
                required
                maxLength={200}
                value={manualChapter}
                onChange={(event) => setManualChapter(event.target.value)}
                placeholder="e.g. Chapter 1: Parts of Speech"
                className={fieldClass}
              />
            </label>
            <label className={`text-xs font-semibold ${palette.secondary}`}>
              Topic title(s) — one per line (or comma-separated)
              <textarea
                required
                rows={3}
                value={manualTopics}
                onChange={(event) => setManualTopics(event.target.value)}
                placeholder={'Nouns and Pronouns\nSubject-Verb Agreement\nActive and Passive Voice'}
                className={`${fieldClass} resize-y`}
              />
            </label>
            <button type="submit" className={`inline-flex items-center gap-1.5 justify-self-start rounded-xl px-4 py-2.5 text-xs font-bold ${palette.button}`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add &amp; Select Topic
            </button>
          </form>
        )}

        {extractedChapters.length > 0 && (
          <div className="mt-4 space-y-3">
            <div className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 ${palette.control}`}>
              <div className="min-w-0">
                <p className="text-xs font-bold">
                  Bulk Draft Queue ({extractedChapters.reduce((n, ch) => n + ch.topics.length, 0)} topics)
                </p>
                {batchProgress ? (
                  <p className={`mt-0.5 text-[11px] tabular-nums ${palette.accent}`}>
                    {batchProgress.active
                      ? `Generating ${batchProgress.done + 1}/${batchProgress.total}: ${batchProgress.label}…`
                      : `Finished: ${batchProgress.done}/${batchProgress.total} drafts saved`}
                  </p>
                ) : (
                  <p className={`mt-0.5 text-[11px] ${palette.secondary}`}>
                    Generate all missing topics as drafts automatically (skips topics already in {selectedCourse?.code ?? 'course'}).
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {batchProgress?.active ? (
                  <button
                    type="button"
                    onClick={() => {
                      batchCancelRef.current = true;
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-500"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Stop Batch
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!selectedCourse || generating}
                    onClick={() =>
                      void runBatchGenerate(
                        extractedChapters.flatMap((ch) =>
                          ch.topics.map((topicTitle) => ({ chapter: ch.chapter, topicTitle }))
                        )
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Generate All Drafts
                  </button>
                )}
              </div>
            </div>

            {extractedChapters.map((item, index) => (
              <div key={`${item.chapter}-${index}`} className={`rounded-xl border p-3 ${palette.control}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">{item.chapter}</h3>
                  <button
                    type="button"
                    disabled={!selectedCourse || Boolean(batchProgress?.active) || generating}
                    onClick={() =>
                      void runBatchGenerate(
                        item.topics.map((topicTitle) => ({ chapter: item.chapter, topicTitle }))
                      )
                    }
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-50 ${palette.surface} ${palette.accent}`}
                  >
                    <Sparkles className="h-3 w-3" />
                    Batch Chapter ({item.topics.length})
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.topics.map((topicName) => {
                    const isPicked =
                      chapter.toLowerCase() === item.chapter.toLowerCase() &&
                      title.toLowerCase() === topicName.toLowerCase();
                    const alreadyExists = Boolean(
                      selectedCourse?.topics.some(
                        (t) => t.title.trim().toLowerCase() === topicName.trim().toLowerCase()
                      )
                    );
                    return (
                      <button
                        type="button"
                        key={`${item.chapter}-${topicName}`}
                        onClick={() => {
                          selectExtractedTopic(item.chapter, topicName);
                          setMobileStep(3);
                          step3Ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                          isPicked ? `${palette.selected} ${palette.accent}` : `${palette.surface} ${palette.secondary}`
                        }`}
                      >
                        {topicName}
                        {alreadyExists ? ' ✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex justify-between gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileStep(1)}
            className={`rounded-xl border px-3 py-2 text-xs font-bold ${palette.control} ${palette.secondary}`}
          >
            ← Course
          </button>
          <button
            type="button"
            onClick={() => setMobileStep(3)}
            className={`rounded-xl px-4 py-2 text-xs font-bold ${palette.button}`}
          >
            Next: Write &amp; Publish →
          </button>
        </div>
      </section>

      <section ref={step3Ref} className={`${mobileStep === 3 ? 'block' : 'hidden lg:block'} rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className={`text-[10.5px] font-extrabold uppercase tracking-wider ${palette.accent}`}>Step 3 · Generate, Preview &amp; Publish</p>
            <h2 className="mt-0.5 font-heading text-base font-bold">{selectedTopic ? 'Edit topic' : 'Create topic draft'}</h2>
            {selectedTopic && <p className={`mt-1 text-xs ${palette.secondary}`}>Version {selectedTopic.version} · {selectedTopic.sizeBytes.toLocaleString()} bytes · {status}</p>}
            {generating && generatingStatus && (
              <p className={`mt-1 text-xs font-semibold ${palette.accent}`}>{generatingStatus}</p>
            )}
          </div>
          <button type="button" onClick={() => void generateDraft()} disabled={generating || !selectedCourse || !chapter.trim() || !title.trim()} className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}>
            {generating ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {generating ? 'Drafting…' : 'Generate Note Draft'}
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

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Writing style (optional)
            <select
              value={discipline}
              onChange={(event) => setDiscipline(event.target.value as DisciplineChoice)}
              className={fieldClass}
            >
              <option value="AUTO">Auto-detect (Recommended)</option>
              <option value="MEDICINE_NURSING">Medicine &amp; Nursing</option>
              <option value="ENGINEERING">Engineering</option>
              <option value="MATHEMATICS">Mathematics &amp; Stats</option>
              <option value="COMPUTER_SCIENCE">Computer Science</option>
              <option value="LAW">Law</option>
              <option value="ECONOMICS">Economics &amp; Business</option>
              <option value="HISTORY_HUMANITIES">History &amp; Humanities</option>
              <option value="GENERAL_SCIENCE">General Sciences</option>
            </select>
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            AI engine
            <select
              value={providerPref}
              onChange={(event) => setProviderPref(event.target.value as ProviderChoice)}
              className={fieldClass}
            >
              <option value="AUTO">Auto (Groq → Gemini)</option>
              <option value="GEMINI">Gemini only</option>
              <option value="GROQ">Groq only</option>
            </select>
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Practice MCQs
            <select
              value={questionCount}
              onChange={(event) => setQuestionCount(Number(event.target.value))}
              className={fieldClass}
            >
              <option value={3}>3 questions</option>
              <option value={5}>5 questions</option>
              <option value={8}>8 questions</option>
            </select>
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
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditorMode('edit')}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                  editorMode === 'edit' ? `${palette.selected} ${palette.accent}` : palette.control
                }`}
              >
                <Pencil className="h-3 w-3" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('preview')}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                  editorMode === 'preview' ? `${palette.selected} ${palette.accent}` : palette.control
                }`}
              >
                <Eye className="h-3 w-3" />
                Live Preview
              </button>
            </div>
            {editorMode === 'edit' ? (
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
                  disabled={generatingDiagram || !selectedCourse || !title.trim()}
                  onClick={() => void generateDiagramForNote()}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold disabled:opacity-50 ${palette.selected} ${palette.accent}`}
                >
                  {generatingDiagram ? (
                    <LoaderCircle className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  {generatingDiagram ? 'Drawing…' : 'AI Color Diagram'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setContent((prev) =>
                      `${prev ? `${prev.trimEnd()}\n\n` : ''}\`\`\`check
question: Quick check — which statement best explains this concept?
A) First option
B) Second option
C) Third option
D) Fourth option
Answer: B
Why: Briefly explain why B is right and fix the common misconception.
\`\`\``
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${palette.control}`}
                >
                  + Quick Check
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setContent((prev) =>
                      `${prev ? `${prev.trimEnd()}\n\n` : ''}\`\`\`steps
title: Worked Example — Step-by-Step Solution
problem: State the exact question clearly before solving.
- Step 1: Set up what we know | Explain the first move in plain words. | $y = x^2$
- Step 2: Apply the rule | Show why this step changes the expression. | $\\frac{dy}{dx} = 2x$
answer: $2x$
\`\`\``
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${palette.control}`}
                >
                  + Worked Steps
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setContent((prev) =>
                      `${prev ? `${prev.trimEnd()}\n\n` : ''}Simple: Write a plain-language analogy a beginner grasps in 10 seconds.\n\nAcademic: Write the precise technical definition, equation, or legal principle.\n\nExam Lens: Point out how examiners ask this and the classic trap to avoid.\n\nExplain It Back: In two simple sentences, explain why this concept works in your own words.`
                    )
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${palette.control}`}
                >
                  + 3 Lenses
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
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                {(['midnight', 'daylight', 'paper'] as const).map((surf) => (
                  <button
                    key={surf}
                    type="button"
                    onClick={() => setPreviewSurface(surf)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold capitalize ${
                      previewSurface === surf ? `${palette.selected} ${palette.accent}` : palette.control
                    }`}
                  >
                    {surf}
                  </button>
                ))}
                <span className={`mx-1 text-xs ${palette.secondary}`}>|</span>
                {(['all', 'simple', 'academic', 'exam'] as const).map((lens) => (
                  <button
                    key={lens}
                    type="button"
                    onClick={() => setPreviewLens(lens)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-bold capitalize ${
                      previewLens === lens ? `${palette.selected} ${palette.accent}` : palette.control
                    }`}
                  >
                    {lens === 'exam' ? 'Exam' : lens}
                  </button>
                ))}
              </div>
            )}
          </div>

          {editorMode === 'edit' ? (
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              rows={16}
              placeholder="Use ## section headings, Why this matters:, Simple:, Academic:, Exam Lens:, Explain It Back:, ```check, ```flow, ```svg, or upload diagrams above."
              className={`mt-1.5 w-full resize-y rounded-xl border px-3 py-3 font-mono text-xs leading-relaxed ${palette.input}`}
            />
          ) : (
            <div
              className={`mt-2 max-h-[680px] overflow-y-auto rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5 text-[var(--text-primary)] ${
                previewSurface === 'paper'
                  ? 'jotta-reader-paper'
                  : previewSurface === 'daylight'
                    ? 'jotta-reader-daylight'
                    : 'jotta-reader-midnight'
              }`}
            >
              {!content.trim() ? (
                <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                  Write or generate a note draft first to preview it inside the student Reader.
                </p>
              ) : (
                <div className="mx-auto max-w-[38rem] space-y-6">
                  <div className="border-b border-[var(--border-hairline)] pb-3">
                    <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--accent-cyan)]">
                      {selectedCourse?.code || 'COURSE'} · {chapter || 'Chapter'}
                    </p>
                    <h3 className="mt-1 font-heading text-2xl font-extrabold leading-tight text-[var(--text-primary)]">
                      {title || 'Untitled Topic'}
                    </h3>
                  </div>

                  {paginateTopic({
                    title: title || 'Untitled Topic',
                    content,
                    gistSummary,
                    verifiedBy: verifiedBy || null,
                  })
                    .filter((p) => p.type === 'body' || p.type === 'quiz')
                    .map((page, pageIdx) =>
                      page.type === 'body' ? (
                        <div key={pageIdx} className="border-b border-[var(--border-hairline)] pb-6 last:border-b-0">
                          <LessonBlocks
                            content={page.content ?? ''}
                            sectionHeading={page.title}
                            activeLens={previewLens}
                            courseCode={selectedCourse?.code || ''}
                            topicTitle={title || ''}
                            previewOnly
                          />
                        </div>
                      ) : page.quiz ? (
                        <div key={pageIdx} className="pt-2">
                          <QuizPage questions={page.quiz} />
                        </div>
                      ) : null
                    )}
                </div>
              )}
            </div>
          )}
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

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void saveTopic('DRAFT')} disabled={saving || Boolean(voicePreload?.active) || !courseId || !title.trim() || !chapter.trim()} className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.control}`}>
            <Save className="h-4 w-4" aria-hidden="true" />
            Save as Draft
          </button>
          <button type="button" onClick={() => void preloadTopicVoice(false)} disabled={saving || Boolean(voicePreload?.active) || !courseId || !title.trim() || !content.trim()} className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.control}`}>
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            Preload Voice
          </button>
          <button type="button" onClick={() => void preloadTopicVoice(true)} disabled={saving || Boolean(voicePreload?.active) || !courseId || !title.trim() || !chapter.trim()} className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50 ${palette.button}`}>
            {voicePreload?.active ? (
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            )}
            {voicePreload?.active ? 'Preloading Voice…' : 'Publish'}
          </button>
          {selectedTopic && (
            <>
              <button type="button" onClick={() => void saveTopic('ARCHIVED')} disabled={saving || Boolean(voicePreload?.active)} className="flex items-center gap-2 rounded-xl border border-amber-500/35 px-4 py-2.5 text-xs font-bold text-amber-500 disabled:opacity-50">
                <Archive className="h-4 w-4" aria-hidden="true" />
                Archive
              </button>
              {confirmDeleteTopicId === selectedTopic.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={deletingTopicId === selectedTopic.id}
                    onClick={() => void deleteTopic(selectedTopic)}
                    className="flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-500 disabled:opacity-50"
                  >
                    {deletingTopicId === selectedTopic.id ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    )}
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTopicId(null)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold ${palette.control} ${palette.secondary}`}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={saving || Boolean(deletingTopicId) || Boolean(voicePreload?.active)}
                  onClick={() => setConfirmDeleteTopicId(selectedTopic.id)}
                  className="flex items-center gap-2 rounded-xl border border-rose-500/35 px-4 py-2.5 text-xs font-bold text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete Topic
                </button>
              )}
            </>
          )}
          {saving && <span className={`flex items-center gap-2 text-xs ${palette.secondary}`}><LoaderCircle className="h-4 w-4 animate-spin" /> Saving changes…</span>}
        </div>

        {voicePreload && (
          <div className={`mt-3 rounded-xl border px-3 py-2.5 ${palette.control}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={`flex items-center gap-1.5 text-xs font-semibold ${voicePreload.allReady ? 'text-emerald-500' : palette.primary}`}>
                {voicePreload.active ? (
                  <LoaderCircle className="h-3.5 w-3.5 animate-spin shrink-0" />
                ) : voicePreload.allReady ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{voicePreload.allReady ? `Voice ready · ${voicePreload.label}` : voicePreload.label}</span>
              </p>
              {voicePreload.active && (
                <button
                  type="button"
                  onClick={() => void stopPreloadAndPublishText()}
                  className="rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] font-bold text-amber-500"
                >
                  Stop &amp; Publish Text Only
                </button>
              )}
            </div>
            {voicePreload.total > 0 && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
                <div
                  className={`h-full rounded-full transition-[width] duration-200 ${voicePreload.allReady ? 'bg-emerald-500' : 'bg-[#22D3EE]'}`}
                  style={{ width: `${Math.min(100, Math.round((voicePreload.done / voicePreload.total) * 100))}%` }}
                />
              </div>
            )}
          </div>
        )}
      </section>

      <section className={`rounded-2xl border p-4 ${palette.surface}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <Volume2 className={`h-5 w-5 shrink-0 ${palette.accent}`} aria-hidden="true" />
            <div>
              <p className={`text-[10.5px] font-extrabold uppercase tracking-wider ${palette.accent}`}>
                Site Voice · Gemini 3.8 Flash TTS
              </p>
              <h2 className="mt-0.5 font-heading text-base font-bold">
                Choose Jotta&apos;s reading voice &amp; style
              </h2>
              <p className={`mt-0.5 text-xs ${palette.secondary}`}>
                Applies across the Reader Listen button for all signed-in students (falls back to device speech if offline).
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Voice
            <select
              value={ttsSettings.voice}
              onChange={(event) =>
                setTtsSettings((prev) => ({ ...prev, voice: event.target.value as TtsVoice }))
              }
              className={fieldClass}
            >
              {TTS_VOICES.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.label} — {voice.tone}
                </option>
              ))}
            </select>
          </label>
          <label className={`text-xs font-semibold ${palette.secondary}`}>
            Voice engine
            <select
              value={ttsSettings.model}
              onChange={(event) =>
                setTtsSettings((prev) => ({ ...prev, model: event.target.value as TtsModel }))
              }
              className={fieldClass}
            >
              {TTS_MODELS.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {TTS_STYLE_PRESETS.map((preset) => {
            const active = ttsSettings.style === preset.style;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => setTtsSettings((prev) => ({ ...prev, style: preset.style }))}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold ${
                  active ? `${palette.selected} ${palette.accent}` : `${palette.control} ${palette.secondary}`
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <label className={`mt-3 block text-xs font-semibold ${palette.secondary}`}>
          Speaking style direction
          <input
            maxLength={240}
            value={ttsSettings.style}
            onChange={(event) => setTtsSettings((prev) => ({ ...prev, style: event.target.value }))}
            placeholder="e.g. Warm, calm university tutor reading clearly"
            className={fieldClass}
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={previewingTts}
            onClick={() => void previewSiteVoice()}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold disabled:opacity-60 ${palette.control} ${palette.accent}`}
          >
            {previewingTts ? (
              <LoaderCircle className="h-4 w-4 animate-spin" />
            ) : playingPreview ? (
              <Square className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
            {previewingTts ? 'Generating preview…' : playingPreview ? 'Stop Preview' : 'Test Voice'}
          </button>
          <button
            type="button"
            disabled={savingTts}
            onClick={() => void saveSiteVoice()}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-60 ${palette.button}`}
          >
            {savingTts ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {savingTts ? 'Saving…' : 'Save Site Voice'}
          </button>
        </div>
      </section>

      {loading && <p className={`flex items-center gap-2 text-xs ${palette.secondary}`}><LoaderCircle className="h-4 w-4 animate-spin" /> Loading course content…</p>}
    </div>
  );
}
