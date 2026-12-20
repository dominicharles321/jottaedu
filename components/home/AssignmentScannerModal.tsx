'use client';

import React, { useRef, useState } from 'react';
import { Camera, CheckCircle2, Image as ImageIcon, LoaderCircle, Sparkles, Upload, X } from 'lucide-react';

interface AssignmentStep {
  title: string;
  body: string;
}

interface AssignmentScannerModalProps {
  open: boolean;
  isDarkMode?: boolean;
  input: string;
  subject?: string;
  reply: string;
  loading: boolean;
  onClose: () => void;
  onInputChange: (value: string) => void;
  onSolve: (promptOverride?: string) => void;
}

const SUBJECT_TAGS = ['GST 101', 'CSC 301', 'MTH 201', 'PHY 101', 'PUH 101', 'CHM 101', 'ECN 201'];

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
    const firstLine = block.split('\n')[0].replace(/^(\d+[.)]|[-*•])\s*/, '').trim();
    const rest = block.split('\n').slice(1).join('\n').trim();
    if (rest) {
      return { title: firstLine || `Step ${index + 1}`, body: rest };
    }
    return { title: `Step ${index + 1}`, body: firstLine };
  });
}

export function AssignmentScannerModal({
  open,
  input,
  reply,
  loading,
  onClose,
  onInputChange,
  onSolve,
}: AssignmentScannerModalProps) {
  const [selectedSubject, setSelectedSubject] = useState('CSC 301');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileNote, setFileNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleFilePicked = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFileNote('Please select a clear JPG, PNG, or WebP photo of your assignment.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setFileNote('Photo is larger than 6 MB. Try cropping closer to the question.');
      return;
    }
    setFileNote('');
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleClearImage = () => {
    setImagePreview(null);
    setFileName('');
    setFileNote('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = input.trim();
    if (!trimmed) {
      setFileNote(
        imagePreview
          ? 'Add a brief note or transcribe the key line so the coach explains the exact method.'
          : 'Paste your question or attach a photo with a short description.'
      );
      return;
    }
    setFileNote('');
    const prefixed = `[Course: ${selectedSubject}] ${trimmed}`;
    onSolve(prefixed);
  };

  const steps = parseSteps(reply);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center"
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
                Step-by-step explanations that teach the method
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

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFilePicked}
          className="hidden"
        />

        {/* Camera / Gallery Dropzone (1px dashed --accent-cyan) */}
        <div className="mt-3">
          {imagePreview ? (
            <div className="relative overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]">
              <img
                src={imagePreview}
                alt="Uploaded assignment preview"
                className="max-h-44 w-full object-contain"
              />
              <button
                type="button"
                onClick={handleClearImage}
                aria-label="Remove attached photo"
                className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <p className="truncate px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                <ImageIcon className="mr-1 inline h-3.5 w-3.5" />
                {fileName}
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)] px-4 py-6 text-center transition-opacity hover:opacity-90"
            >
              <Upload className="h-6 w-6 text-[var(--accent-cyan)]" strokeWidth={2} />
              <span className="font-heading text-xs font-bold text-[var(--text-primary)]">
                Tap to snap or upload assignment photo
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                JPG, PNG, or WebP · Max 6 MB
              </span>
            </button>
          )}
        </div>

        {/* Subject Tags (--accent-violet) */}
        <div className="no-scrollbar mt-3 flex gap-1.5 overflow-x-auto pb-1">
          {SUBJECT_TAGS.map((tag) => {
            const active = selectedSubject === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedSubject(tag)}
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
            rows={4}
            aria-label="Assignment question"
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            placeholder={
              imagePreview
                ? 'Type the key equation or prompt shown in your photo...'
                : 'Paste your assignment question here (e.g., solve 2x² + 5x - 3 = 0 by completing the square)...'
            }
            className="w-full rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />

          {fileNote && (
            <p role="status" className="text-xs font-semibold text-[var(--accent-violet)]">
              {fileNote}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="jotta-btn-cyan flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl text-sm font-extrabold disabled:opacity-55"
          >
            {loading ? (
              <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2.2} />
            ) : (
              <Sparkles className="h-4 w-4" strokeWidth={2.2} />
            )}
            {loading ? 'Working through steps…' : 'Explain Step-by-Step'}
          </button>
        </form>

        {/* Numbered Step-by-Step Explanation Cards */}
        {steps.length > 0 && (
          <div className="mt-4 space-y-2.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-cyan)]">
              <CheckCircle2 className="h-4 w-4" strokeWidth={2.2} />
              Step-by-step method ({selectedSubject})
            </p>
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
