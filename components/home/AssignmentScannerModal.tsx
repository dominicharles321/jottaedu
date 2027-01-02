'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  Lightbulb,
  LoaderCircle,
  PenLine,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { renderInlineText } from '@/lib/reader/inlineText';
import { MathExpression } from '@/lib/reader/mathText';
import {
  parseCoachResponse,
  splitCoachBodySegments,
} from '@/lib/assignment/parseCoachResponse';

interface AssignmentScannerModalProps {
  open: boolean;
  isDarkMode?: boolean;
  input: string;
  subject: string;
  imageFile: File | null;
  imagePreviewUrl: string;
  reply: string;
  error: string;
  loading: boolean;
  remainingToday: number | null;
  dailyLimit: number | null;
  aiConfigured: boolean | null;
  onClose: () => void;
  onInputChange: (value: string) => void;
  onSubjectChange: (value: string) => void;
  onImageChange: (file: File | null) => void;
  onClearError: () => void;
  onReset: () => void;
  onSolve: () => void;
}

const SUBJECT_TAGS = ['General', 'GST 101', 'CSC 301', 'MTH 201', 'PHY 101', 'PUH 101', 'CHM 101', 'ECN 201'];
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_RAW_PICK_BYTES = 18 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
const COMPRESSIBLE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_DIMENSION = 1600;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function optimizeAssignmentPhoto(inputFile: File): Promise<File> {
  const mime = inputFile.type.toLowerCase();
  // Keep HEIC/HEIF untouched so browsers that can't decode them to canvas still upload cleanly.
  if (!COMPRESSIBLE_TYPES.has(mime)) return inputFile;
  // Small already-clean photos don't need re-encoding.
  if (inputFile.size <= 1.2 * 1024 * 1024) return inputFile;

  const objectUrl = URL.createObjectURL(inputFile);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image. Try another photo.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return inputFile;

    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/jpeg', 0.85)
    );
    if (!blob || blob.size >= inputFile.size) return inputFile;

    return new File([blob], inputFile.name.replace(/\.\w+$/, '.jpg') || 'assignment.jpg', {
      type: 'image/jpeg',
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function CoachFormattedBody({ body }: { body: string }) {
  const segments = useMemo(() => splitCoachBodySegments(body), [body]);

  if (segments.length === 0) return null;

  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
      {segments.map((segment, idx) => {
        if (segment.type === 'math') {
          return (
            <div key={idx} className="my-1.5">
              <MathExpression latex={segment.latex} display />
            </div>
          );
        }

        if (segment.type === 'list') {
          return (
            <ul key={idx} className="space-y-1.5 pl-4">
              {segment.items.map((item, itemIdx) => (
                <li key={itemIdx} className="list-disc marker:text-[var(--accent-cyan)]">
                  <span>{renderInlineText(item)}</span>
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={idx} className="whitespace-pre-line">
            {renderInlineText(segment.text)}
          </p>
        );
      })}
    </div>
  );
}

export function AssignmentScannerModal({
  open,
  input,
  subject,
  imageFile,
  imagePreviewUrl,
  reply,
  error,
  loading,
  remainingToday,
  dailyLimit,
  aiConfigured,
  onClose,
  onInputChange,
  onSubjectChange,
  onImageChange,
  onClearError,
  onReset,
  onSolve,
}: AssignmentScannerModalProps) {
  const [fileNote, setFileNote] = useState('');
  const [optimizingImage, setOptimizingImage] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'all' | 'writeThis' | null>(null);
  const [activeTab, setActiveTab] = useState<'steps' | 'writeThis'>('steps');
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveTab('steps');
    setCopiedKey(null);
  }, [reply]);

  const parsed = useMemo(() => parseCoachResponse(reply), [reply]);

  if (!open) return null;

  const resetFileInputs = () => {
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const handleFilePicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const rawFile = event.target.files?.[0];
    if (!rawFile) return;

    const mime = rawFile.type.toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      setFileNote('Choose a JPEG, PNG, WebP, or HEIC photo of your assignment.');
      resetFileInputs();
      return;
    }
    if (rawFile.size > MAX_RAW_PICK_BYTES) {
      setFileNote('Photo is too large to process. Try cropping closer to the question.');
      resetFileInputs();
      return;
    }

    setFileNote('');
    onClearError();
    setOptimizingImage(true);
    try {
      const readyFile = await optimizeAssignmentPhoto(rawFile);
      if (readyFile.size > MAX_UPLOAD_BYTES) {
        setFileNote('Photo is larger than 8 MB. Try cropping closer to the question.');
        resetFileInputs();
        return;
      }
      onImageChange(readyFile);
    } catch (err) {
      setFileNote(err instanceof Error ? err.message : 'Could not read that photo.');
      resetFileInputs();
    } finally {
      setOptimizingImage(false);
    }
  };

  const handleClearImage = () => {
    onImageChange(null);
    setFileNote('');
    resetFileInputs();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!input.trim() && !imageFile) {
      setFileNote('Attach a clear photo or type your assignment question first.');
      return;
    }
    if (remainingToday === 0) {
      setFileNote(
        dailyLimit
          ? `Daily limit reached (${dailyLimit}/${dailyLimit}). Resets at 8:00 AM WAT.`
          : 'Daily limit reached. Resets at 8:00 AM WAT.'
      );
      return;
    }
    setFileNote('');
    onClearError();
    onSolve();
  };

  const handleCopyText = async (text: string, key: 'all' | 'writeThis') => {
    const value = text.trim();
    if (!value || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleResetAll = () => {
    setFileNote('');
    setActiveTab('steps');
    setCopiedKey(null);
    resetFileInputs();
    onReset();
  };

  const hasAnswer = parsed.steps.length > 0 || Boolean(parsed.writeThis) || Boolean(parsed.keyPoints);
  const quotaExhausted = remainingToday === 0;
  const activeError = error || fileNote;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Snap Assignment Coach"
      onClick={onClose}
    >
      <div
        className="jotta-slide-up max-h-[92vh] w-full max-w-[430px] overflow-y-auto rounded-t-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:rounded-[22px]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-cyan-tint)] text-[var(--accent-cyan)]">
              <Camera className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <div>
              <h2 className="font-heading text-base font-extrabold text-[var(--text-primary)]">
                Snap Assignment Coach
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {remainingToday !== null && dailyLimit !== null ? (
                  <span className="font-semibold tabular-nums text-[var(--accent-cyan)]">
                    {remainingToday} of {dailyLimit} scans left today
                  </span>
                ) : (
                  'Step-by-step explanations that teach the method'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Snap Assignment Coach"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-surface-sub)]"
          >
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
        </div>

        {aiConfigured === false && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-[var(--text-primary)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" strokeWidth={2.2} />
            <p className="leading-relaxed">
              Assignment Coach isn&apos;t connected yet. Once the service key is configured, photo and
              text scans will work right here.
            </p>
          </div>
        )}

        {/* Hidden file inputs: camera (back camera) and gallery (pick existing screenshot) */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          capture="environment"
          onChange={handleFilePicked}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          onChange={handleFilePicked}
          className="hidden"
        />

        {/* Photo preview or Camera + Gallery actions */}
        <div className="mt-3">
          {imageFile && imagePreviewUrl ? (
            <div className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]">
              <img
                src={imagePreviewUrl}
                alt="Uploaded assignment preview"
                className="max-h-48 w-full object-contain"
              />
              <button
                type="button"
                onClick={handleClearImage}
                aria-label="Remove attached photo"
                className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                <p className="truncate">
                  <ImageIcon className="mr-1 inline h-3.5 w-3.5" />
                  {imageFile.name}
                </p>
                <span className="shrink-0 tabular-nums">{formatFileSize(imageFile.size)}</span>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] p-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={optimizingImage}
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-2.5 text-center transition-opacity hover:opacity-90 disabled:opacity-55"
                >
                  <Camera className="h-5 w-5 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                  <span className="font-heading text-[11px] font-bold text-[var(--text-primary)]">
                    Take Photo
                  </span>
                </button>
                <button
                  type="button"
                  disabled={optimizingImage}
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-2.5 text-center transition-opacity hover:opacity-90 disabled:opacity-55"
                >
                  {optimizingImage ? (
                    <LoaderCircle className="h-5 w-5 animate-spin text-[var(--accent-cyan)]" strokeWidth={2.2} />
                  ) : (
                    <Upload className="h-5 w-5 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                  )}
                  <span className="font-heading text-[11px] font-bold text-[var(--text-primary)]">
                    {optimizingImage ? 'Preparing…' : 'Upload Photo'}
                  </span>
                </button>
              </div>
              <p className="mt-2 text-center text-[11px] text-[var(--text-secondary)]">
                JPG, PNG, WebP, or HEIC · Max 8 MB (photo alone works!)
              </p>
            </div>
          )}
        </div>

        {/* Subject Tags (--accent-violet) */}
        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {SUBJECT_TAGS.map((tag) => {
            const active = subject === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onSubjectChange(tag)}
                className={`min-h-[34px] shrink-0 rounded-full px-3 text-[11px] font-bold transition-colors ${
                  active
                    ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
                    : 'bg-[var(--accent-violet-tint)] text-[var(--accent-violet)]'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <textarea
            rows={3}
            aria-label="Assignment question"
            value={input}
            onChange={(event) => {
              onInputChange(event.target.value);
              if (fileNote) setFileNote('');
            }}
            placeholder={
              imageFile
                ? 'Optional: add extra context (e.g., "Solve Q3 only using completing the square")...'
                : 'Or paste your assignment question here (e.g., solve 2x² + 5x - 3 = 0)...'
            }
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />

          {activeError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs font-medium text-rose-500"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2.2} />
              <p className="leading-relaxed">{activeError}</p>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || optimizingImage || quotaExhausted}
            className="jotta-btn-cyan flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl text-sm font-extrabold disabled:opacity-55"
          >
            {loading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2.2} />
            ) : (
              <Sparkles className="h-4 w-4" strokeWidth={2.2} />
            )}
            {loading
              ? 'Working through steps…'
              : quotaExhausted
              ? 'Daily limit reached'
              : 'Explain Step-by-Step'}
          </button>
        </form>

        {/* Step-by-Step Explanation & "Write this" Notebook Answer */}
        {hasAnswer && (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-cyan)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2.2} />
                <span className="truncate">Solution ({subject})</span>
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyText(reply, 'all')}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {copiedKey === 'all' ? (
                    <Check className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2.4} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  {copiedKey === 'all' ? 'Copied' : 'Copy all'}
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={2} />
                  New
                </button>
              </div>
            </div>

            {/* Segmented Tab Switcher: Explain vs Write this */}
            <div
              role="tablist"
              aria-label="Assignment Coach answer view"
              className="grid grid-cols-2 gap-1.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'steps'}
                onClick={() => setActiveTab('steps')}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                  activeTab === 'steps'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                <span>Steps ({parsed.steps.length})</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'writeThis'}
                onClick={() => setActiveTab('writeThis')}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-bold transition-colors ${
                  activeTab === 'writeThis'
                    ? 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PenLine className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                <span>Write this</span>
              </button>
            </div>

            {activeTab === 'steps' ? (
              <div role="tabpanel" aria-label="Step-by-step explanation" className="space-y-2.5">
                {parsed.steps.map((step, index) => (
                  <div
                    key={index}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3.5"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan)] font-heading text-[11px] font-extrabold tabular-nums text-[var(--accent-cyan-fg)]">
                        {index + 1}
                      </span>
                      <h3 className="text-[13px] font-bold leading-snug text-[var(--text-primary)]">
                        {renderInlineText(step.title)}
                      </h3>
                    </div>
                    <div className="mt-2">
                      <CoachFormattedBody body={step.body} />
                    </div>
                  </div>
                ))}

                {parsed.keyPoints && (
                  <div className="rounded-xl border border-[var(--accent-violet)]/35 bg-[var(--accent-violet-tint)] p-3.5">
                    <div className="flex items-center gap-2">
                      <Lightbulb
                        className="h-4 w-4 shrink-0 text-[var(--accent-violet)]"
                        strokeWidth={2.2}
                      />
                      <h3 className="text-xs font-extrabold text-[var(--text-primary)]">
                        {renderInlineText(parsed.keyPoints.title)}
                      </h3>
                    </div>
                    <div className="mt-2">
                      <CoachFormattedBody body={parsed.keyPoints.body} />
                    </div>
                  </div>
                )}

                {parsed.writeThis && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('writeThis')}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-xl border border-[var(--accent-cyan)]/45 bg-[var(--accent-cyan-tint)] px-3.5 py-2.5 text-left transition-opacity hover:opacity-90"
                  >
                    <span className="flex items-center gap-2">
                      <PenLine className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                      <span className="text-xs font-bold text-[var(--text-primary)]">
                        Ready to put it in your book? Open Write this
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                  </button>
                )}
              </div>
            ) : (
              <div
                role="tabpanel"
                aria-label="What to write in your notebook"
                className="rounded-2xl border border-[var(--accent-cyan)]/45 border-l-4 border-l-[var(--accent-cyan)] bg-[var(--bg-surface)] p-4"
              >
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2.5">
                  <div>
                    <h3 className="flex items-center gap-1.5 font-heading text-sm font-extrabold text-[var(--text-primary)]">
                      <PenLine className="h-4 w-4 text-[var(--accent-cyan)]" strokeWidth={2.2} />
                      <span>Write this in your book</span>
                    </h3>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                      {parsed.hasExplicitWriteThis
                        ? 'Clean, exam-ready wording with textbook equations.'
                        : 'Concise worked lines ready to copy and study.'}
                    </p>
                  </div>
                  {parsed.writeThis && (
                    <button
                      type="button"
                      onClick={() => void handleCopyText(parsed.writeThis!.body, 'writeThis')}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-full bg-[var(--accent-cyan)] px-3 text-[11px] font-bold text-[var(--accent-cyan-fg)] transition-opacity hover:opacity-90"
                    >
                      {copiedKey === 'writeThis' ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={2.2} />
                      )}
                      {copiedKey === 'writeThis' ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>

                {parsed.writeThis && <CoachFormattedBody body={parsed.writeThis.body} />}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
