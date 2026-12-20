'use client';

import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Image as ImageIcon,
  LoaderCircle,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';

interface AssignmentStep {
  title: string;
  body: string;
}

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

function parseSteps(text: string): AssignmentStep[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  const blocks = cleaned
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (blocks.length <= 1) {
    return [{ title: 'Step-by-step explanation', body: cleaned }];
  }
  return blocks.map((block, index) => {
    const lines = block.split('\n');
    const firstLine = lines[0].replace(/^(\d+[.)]|[-*•]|#+)\s*/, '').replace(/\*\*/g, '').trim();
    const rest = lines.slice(1).join('\n').trim();
    if (rest) {
      return { title: firstLine || `Step ${index + 1}`, body: rest };
    }
    return { title: `Step ${index + 1}`, body: firstLine };
  });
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
  const [copied, setCopied] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleCopy = async () => {
    if (!reply.trim() || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(reply.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleResetAll = () => {
    setFileNote('');
    resetFileInputs();
    onReset();
  };

  const steps = parseSteps(reply);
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

        {/* Numbered Step-by-Step Explanation Cards */}
        {steps.length > 0 && (
          <div className="mt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-cyan)]">
                <CheckCircle2 className="h-4 w-4" strokeWidth={2.2} />
                Step-by-step method ({subject})
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2.4} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  {copied ? 'Copied' : 'Copy'}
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
            {steps.map((step, index) => (
              <div
                key={index}
                className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan)] font-heading text-[11px] font-extrabold tabular-nums text-[var(--accent-cyan-fg)]">
                    {index + 1}
                  </span>
                  <h3 className="text-xs font-bold text-[var(--text-primary)]">{step.title}</h3>
                </div>
                <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[var(--text-secondary)]">
                  {step.body}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
