'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Layers,
  List,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Sun,
  Moon,
  X,
} from 'lucide-react';

export interface DiagramLabelItem {
  num: string;
  title: string;
  detail?: string;
  x?: number; // 0-100 percentage from left
  y?: number; // 0-100 percentage from top
}

export interface StructuredDiagramData {
  title?: string;
  discipline?: string;
  image?: string;
  caption?: string;
  labels?: DiagramLabelItem[];
  paperBack?: boolean;
}

export interface FlowStep {
  title: string;
  detail?: string;
  tone?: 'cyan' | 'violet' | 'positive';
}

export interface FlowDiagramData {
  title?: string;
  discipline?: string;
  caption?: string;
  direction?: 'vertical' | 'horizontal';
  steps: FlowStep[];
}

/** Strict URL allowlist so untrusted markdown can never inject javascript:/data: URLs */
export function isSafeDiagramUrl(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const ALLOWED_SVG_TAGS = new Set([
  'svg',
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'title',
  'desc',
  'pattern',
]);

const ALLOWED_SVG_ATTRS = new Set([
  'viewbox',
  'width',
  'height',
  'xmlns',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-opacity',
  'fill-opacity',
  'opacity',
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'points',
  'transform',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-anchor',
  'dominant-baseline',
  'letter-spacing',
  'dx',
  'dy',
  'id',
  'markerwidth',
  'markerheight',
  'refx',
  'refy',
  'orient',
  'markerunits',
  'marker-end',
  'marker-start',
  'marker-mid',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'clip-path',
  'preserveaspectratio',
  'role',
  'aria-label',
  'class',
]);

/** Safe React-based SVG sanitizer + DOM serializer (strips scripts, events, foreignObject, external refs) */
export function sanitizeSvgMarkup(rawSvg: string): string {
  if (typeof window === 'undefined' || !rawSvg.trim()) return '';
  try {
    // Extract just the <svg>...</svg> block in case stray markdown fences/text slipped in
    const match = rawSvg.match(/<svg\b[\s\S]*?<\/svg>/i);
    let candidate = (match ? match[0] : rawSvg.trim()).replace(/```$/g, '').trim();
    if (!/^<svg\b/i.test(candidate)) return '';

    // Ensure XML namespace exists before strict image/svg+xml parsing
    if (!/\bxmlns\s*=/i.test(candidate.slice(0, candidate.indexOf('>') + 1))) {
      candidate = candidate.replace(/^<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    }

    // Escape bare '&' (e.g. "Supply & Demand") outside valid XML entities so parsererror won't fire
    candidate = candidate.replace(
      /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g,
      '&amp;'
    );

    const parser = new DOMParser();
    const doc = parser.parseFromString(candidate, 'image/svg+xml');
    const svg = doc.querySelector('svg');
    if (!svg || doc.querySelector('parsererror')) return '';

    const sanitizeNode = (node: Element) => {
      const tag = node.tagName.toLowerCase();
      if (!ALLOWED_SVG_TAGS.has(tag)) {
        node.remove();
        return;
      }
      // Strip disallowed attributes and any unsafe values
      for (const attr of Array.from(node.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith('on') || !ALLOWED_SVG_ATTRS.has(name)) {
          node.removeAttribute(attr.name);
          continue;
        }
        if (/javascript:|data:|vbscript:|expression\(/i.test(val)) {
          node.removeAttribute(attr.name);
          continue;
        }
        if (
          (name === 'marker-end' ||
            name === 'marker-start' ||
            name === 'marker-mid' ||
            name === 'clip-path' ||
            name === 'fill' ||
            name === 'stroke' ||
            name === 'mask') &&
          /url\(/i.test(val)
        ) {
          if (!/^url\(#[-a-zA-Z0-9_]+\)$/.test(val)) {
            node.removeAttribute(attr.name);
          }
        }
      }
      // Recurse over children snapshot
      for (const child of Array.from(node.children)) {
        sanitizeNode(child);
      }
    };

    sanitizeNode(svg);
    if (!svg.getAttribute('xmlns')) {
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    svg.setAttribute('style', 'max-width:100%;height:auto;display:block;margin:0 auto;');
    return new XMLSerializer().serializeToString(svg);
  } catch {
    return '';
  }
}

export function parseStructuredDiagram(raw: string): StructuredDiagramData | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Allow JSON format first
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as StructuredDiagramData;
      if (parsed && typeof parsed === 'object') {
        const safeImage = isSafeDiagramUrl(parsed.image) ? parsed.image?.trim() : undefined;
        return {
          title: typeof parsed.title === 'string' ? parsed.title.trim() : undefined,
          discipline: typeof parsed.discipline === 'string' ? parsed.discipline.trim() : undefined,
          image: safeImage,
          caption: typeof parsed.caption === 'string' ? parsed.caption.trim() : undefined,
          paperBack: Boolean(parsed.paperBack),
          labels: Array.isArray(parsed.labels)
            ? parsed.labels
                .filter((l) => l && typeof l.title === 'string')
                .map((l, idx) => ({
                  num: String(l.num ?? idx + 1),
                  title: l.title.trim(),
                  detail: typeof l.detail === 'string' ? l.detail.trim() : undefined,
                  x: typeof l.x === 'number' && Number.isFinite(l.x) ? Math.min(96, Math.max(4, l.x)) : undefined,
                  y: typeof l.y === 'number' && Number.isFinite(l.y) ? Math.min(96, Math.max(4, l.y)) : undefined,
                }))
            : [],
        };
      }
    } catch {
      // fall through to key-value format
    }
  }

  // Human-friendly key-value format for admins:
  // title: Human Heart Blood Flow
  // discipline: Nursing / Anatomy
  // image: https://...
  // caption: Oxygen-poor blood enters the right atrium...
  // paper: true
  // labels:
  // - 1 | Superior Vena Cava | Returns blood from upper body | 48,22
  const data: StructuredDiagramData = { labels: [] };
  let inLabels = false;
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^labels?\s*:/i.test(line)) {
      inLabels = true;
      continue;
    }
    if (inLabels && /^[-*•]\s+/.test(line)) {
      const parts = line
        .replace(/^[-*•]\s+/, '')
        .split('|')
        .map((p) => p.trim());
      if (parts.length >= 2) {
        const coords = parts[3]?.match(/^(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)$/);
        data.labels!.push({
          num: parts[0] || String(data.labels!.length + 1),
          title: parts[1],
          detail: parts[2] || undefined,
          x: coords ? Math.min(96, Math.max(4, Number(coords[1]))) : undefined,
          y: coords ? Math.min(96, Math.max(4, Number(coords[2]))) : undefined,
        });
      }
      continue;
    }
    inLabels = false;
    const match = line.match(/^([a-zA-Z]+)\s*:\s*(.+)$/);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const val = match[2].trim();
    if (key === 'title') data.title = val;
    else if (key === 'discipline' || key === 'subject') data.discipline = val;
    else if (key === 'image' || key === 'url' || key === 'src') {
      if (isSafeDiagramUrl(val)) data.image = val;
    } else if (key === 'caption' || key === 'note') data.caption = val;
    else if (key === 'paper' || key === 'paperback') {
      data.paperBack = val.toLowerCase() === 'true' || val.toLowerCase() === 'yes';
    }
  }
  if (!data.image && !data.title && (!data.labels || data.labels.length === 0)) return null;
  return data;
}

export function parseFlowDiagram(raw: string): FlowDiagramData | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as FlowDiagramData;
      if (parsed && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
        return parsed;
      }
    } catch {
      // fall through
    }
  }

  let title: string | undefined;
  let discipline: string | undefined;
  let caption: string | undefined;
  let direction: 'vertical' | 'horizontal' = 'vertical';
  const steps: FlowStep[] = [];

  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const header = line.match(/^(title|discipline|caption|direction)\s*:\s*(.+)$/i);
    if (header) {
      const key = header[1].toLowerCase();
      const val = header[2].trim();
      if (key === 'title') title = val;
      else if (key === 'discipline') discipline = val;
      else if (key === 'caption') caption = val;
      else if (key === 'direction' && val.toLowerCase() === 'horizontal') direction = 'horizontal';
      continue;
    }
    const clean = line.replace(/^(?:[-*•→>]|\d+[.)])\s*/, '');
    const [stepTitle, stepDetail, rawTone] = clean.split('|').map((s) => s.trim());
    if (!stepTitle) continue;
    const tone: FlowStep['tone'] =
      rawTone === 'violet' || rawTone === 'positive' || rawTone === 'cyan'
        ? rawTone
        : steps.length % 3 === 1
          ? 'violet'
          : steps.length % 3 === 2
            ? 'positive'
            : 'cyan';
    steps.push({ title: stepTitle, detail: stepDetail || undefined, tone });
  }

  if (steps.length === 0) return null;
  return { title, discipline, caption, direction, steps };
}

interface DiagramZoomModalProps {
  title: string;
  caption?: string;
  imageUrl?: string;
  sanitizedSvg?: string;
  labels?: DiagramLabelItem[];
  defaultPaper?: boolean;
  onClose: () => void;
}

export function DiagramZoomModal({
  title,
  caption,
  imageUrl,
  sanitizedSvg,
  labels = [],
  defaultPaper = false,
  onClose,
}: DiagramZoomModalProps) {
  const [zoom, setZoom] = useState(1);
  const [paperMode, setPaperMode] = useState(defaultPaper);
  const [showLegend, setShowLegend] = useState(labels.length > 0);
  const [activePin, setActivePin] = useState<string | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; scrollLeft: number; scrollTop: number }>({
    active: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
  });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const pinchRef = useRef<{ active: boolean; startDist: number; startZoom: number }>({
    active: false,
    startDist: 0,
    startZoom: 1,
  });

  const getTouchDistance = (t1: React.Touch, t2: React.Touch) => {
    const dx = t1.clientX - t2.clientX;
    const dy = t1.clientY - t2.clientY;
    return Math.hypot(dx, dy);
  };

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      dragRef.current.active = false;
      pinchRef.current = {
        active: true,
        startDist: getTouchDistance(e.touches[0], e.touches[1]),
        startZoom: zoom,
      };
    }
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current.active && pinchRef.current.startDist > 0) {
      const nextDist = getTouchDistance(e.touches[0], e.touches[1]);
      const ratio = nextDist / pinchRef.current.startDist;
      const nextZoom = Math.min(4, Math.max(1, Number((pinchRef.current.startZoom * ratio).toFixed(2))));
      setZoom(nextZoom);
    }
  };

  const onTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current.active = false;
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && pinchRef.current.active) return;
    const el = viewportRef.current;
    if (!el || zoom <= 1) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pinchRef.current.active) return;
    const el = viewportRef.current;
    if (!el || !dragRef.current.active) return;
    el.scrollLeft = dragRef.current.scrollLeft - (e.clientX - dragRef.current.startX);
    el.scrollTop = dragRef.current.scrollTop - (e.clientY - dragRef.current.startY);
  };

  const onPointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-[#F8FAFC]"
    >
      {/* Top Controls */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#070a0f] px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate font-heading text-sm font-bold text-[#F8FAFC]">{title}</p>
          <p className="text-[11px] tabular-nums text-[#9aa7ba]">
            {Math.round(zoom * 100)}% · Pinch or drag to inspect
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaperMode((p) => !p)}
            aria-label={paperMode ? 'Use dark canvas behind diagram' : 'Use light paper behind diagram'}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[#F8FAFC]"
          >
            {paperMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          {labels.length > 0 && (
            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              aria-label="Toggle labeled key"
              className={`flex h-9 items-center gap-1 rounded-full border px-2.5 text-xs font-bold ${
                showLegend
                  ? 'border-[#22d3ee]/60 bg-[#22d3ee]/20 text-[#67e8f9]'
                  : 'border-white/15 bg-white/10 text-[#F8FAFC]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Key
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagram zoom viewer"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[#F8FAFC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Pan / Zoom Viewport (explicitly pinch-zoomable on mobile) */}
      <div
        ref={viewportRef}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerUp}
        className={`jotta-zoomable-media flex flex-1 items-center justify-center overflow-auto p-4 ${
          zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div
          style={{
            width: `${zoom * 100}%`,
            maxWidth: zoom === 1 ? '820px' : 'none',
            minWidth: zoom > 1 ? `${zoom * 320}px` : 'auto',
          }}
          className={`relative mx-auto rounded-2xl p-3 transition-[width] duration-150 ${
            paperMode ? 'bg-white text-[#0b1120]' : 'bg-[#0c1018] text-[#F8FAFC]'
          }`}
        >
          {imageUrl && (
            <div className="relative">
              <img
                src={imageUrl}
                alt={title}
                referrerPolicy="no-referrer"
                draggable={false}
                className="mx-auto block w-full rounded-xl object-contain"
              />
              {labels.map((label) =>
                label.x !== undefined && label.y !== undefined ? (
                  <button
                    key={label.num}
                    type="button"
                    onClick={() => setActivePin(activePin === label.num ? null : label.num)}
                    style={{ left: `${label.x}%`, top: `${label.y}%` }}
                    className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md ${
                      activePin === label.num
                        ? 'scale-125 bg-[#9366ff] text-white'
                        : 'bg-[#0284c7] text-white'
                    }`}
                  >
                    {label.num}
                  </button>
                ) : null
              )}
            </div>
          )}

          {sanitizedSvg && (
            <div
              className="mx-auto w-full"
              // Safe: sanitized via strict DOM allowlist above (no scripts, events, foreignObject, or unsafe URLs)
              dangerouslySetInnerHTML={{ __html: sanitizedSvg }}
            />
          )}
        </div>
      </div>

      {/* Optional Legend Drawer */}
      {showLegend && labels.length > 0 && (
        <div className="max-h-40 overflow-y-auto border-t border-white/10 bg-[#070a0f] px-4 py-2.5">
          <div className="mx-auto grid max-w-2xl gap-1.5 sm:grid-cols-2">
            {labels.map((label) => {
              const selected = activePin === label.num;
              return (
                <button
                  key={label.num}
                  type="button"
                  onClick={() => setActivePin(selected ? null : label.num)}
                  className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 text-left text-xs ${
                    selected
                      ? 'border-[#22d3ee]/60 bg-[#22d3ee]/15 text-[#F8FAFC]'
                      : 'border-white/10 bg-white/5 text-[#CBD5E1]'
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#22d3ee] text-[10px] font-extrabold text-[#01131a]">
                    {label.num}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold text-[#F8FAFC]">{label.title}</span>
                    {label.detail && <span className="block text-[11px] text-[#9aa7ba]">{label.detail}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Zoom Controls */}
      <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-[#070a0f] px-4 py-2.5">
        <p className="min-w-0 flex-1 truncate text-[11px] text-[#9aa7ba]">
          {caption ?? 'Pinch or tap + to inspect fine labels and measurements.'}
        </p>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
            disabled={zoom <= 1}
            aria-label="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/10 text-[#F8FAFC] disabled:opacity-35"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            aria-label="Reset zoom"
            className="flex h-9 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-bold tabular-nums text-[#F8FAFC]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {zoom.toFixed(1)}×
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
            disabled={zoom >= 4}
            aria-label="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#22d3ee] text-[#01131a] disabled:opacity-35"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function SvgDiagramCard({
  rawSvg,
  caption,
  previewOnly = false,
}: {
  rawSvg: string;
  caption?: string;
  previewOnly?: boolean;
}) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [paperBack, setPaperBack] = useState(false);
  const safeSvg = useMemo(() => sanitizeSvgMarkup(rawSvg), [rawSvg]);

  if (!safeSvg) {
    // Only show diagnostic editor warnings inside Admin Live Preview — never to students
    if (!previewOnly) return null;
    return (
      <div className="rounded-2xl border border-dashed border-amber-500/45 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300">
        Diagram preview unavailable. Check that this SVG starts with <code>&lt;svg&gt;</code>, ends with <code>&lt;/svg&gt;</code>, and has valid XML tags.
      </div>
    );
  }

  return (
    <>
      <figure className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <Layers className="h-3.5 w-3.5 text-[var(--accent-cyan)]" strokeWidth={2} />
            Vector Diagram
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPaperBack((p) => !p)}
              className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--text-primary)]"
            >
              {paperBack ? 'Dark Bg' : 'Paper Bg'}
            </button>
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-cyan)]"
            >
              <Maximize2 className="h-3 w-3" strokeWidth={2.2} />
              Zoom
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          aria-label="Open diagram in zoom viewer"
          className={`block w-full overflow-x-auto p-4 text-center ${
            paperBack ? 'bg-white' : 'bg-[var(--bg-surface)]'
          }`}
        >
          <div
            className="mx-auto flex justify-center"
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
        </button>

        {caption && (
          <figcaption className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {caption}
          </figcaption>
        )}
      </figure>

      {zoomOpen && (
        <DiagramZoomModal
          title={caption ?? 'Vector Diagram'}
          caption={caption}
          sanitizedSvg={safeSvg}
          defaultPaper={paperBack}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </>
  );
}

export function StructuredDiagramCard({
  data,
}: {
  data: StructuredDiagramData;
}) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [activePin, setActivePin] = useState<string | null>(null);
  const [paperBack, setPaperBack] = useState(Boolean(data.paperBack));
  const [imgFailed, setImgFailed] = useState(false);
  const labels = data.labels ?? [];

  return (
    <>
      <figure className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="flex items-start justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
          <div className="min-w-0">
            {data.discipline && (
              <span className="inline-block rounded-full bg-[var(--accent-violet-tint)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-violet)]">
                {data.discipline}
              </span>
            )}
            <p className="mt-1 font-heading text-sm font-bold text-[var(--text-primary)]">
              {data.title ?? 'Labeled Study Diagram'}
            </p>
          </div>
          {data.image && !imgFailed && (
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPaperBack((p) => !p)}
                className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-2.5 py-1 text-[10.5px] font-bold text-[var(--text-primary)]"
              >
                {paperBack ? 'Dark' : 'Paper'}
              </button>
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-cyan-tint)] px-2.5 py-1 text-[11px] font-bold text-[var(--accent-cyan)]"
              >
                <Maximize2 className="h-3 w-3" strokeWidth={2.2} />
                Zoom
              </button>
            </div>
          )}
        </div>

        {data.image && (
          <div
            className={`relative p-3 ${paperBack ? 'bg-white' : 'bg-[var(--bg-surface-sub)]'}`}
          >
            {imgFailed ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-8 text-center">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Diagram image couldn&apos;t load
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Check your connection and retry. Labels below are still readable.
                </p>
                <button
                  type="button"
                  onClick={() => setImgFailed(false)}
                  className="mt-1 rounded-full bg-[var(--accent-cyan-tint)] px-3 py-1 text-[11px] font-bold text-[var(--accent-cyan)]"
                >
                  Retry image
                </button>
              </div>
            ) : (
              <>
                <img
                  src={data.image}
                  alt={data.title ?? 'Study diagram'}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  onClick={() => setZoomOpen(true)}
                  className="mx-auto max-h-[380px] w-full cursor-zoom-in rounded-xl object-contain"
                />
                {labels.map((label) =>
                  label.x !== undefined && label.y !== undefined ? (
                    <button
                      key={label.num}
                      type="button"
                      onClick={() => setActivePin(activePin === label.num ? null : label.num)}
                      style={{ left: `${label.x}%`, top: `${label.y}%` }}
                      aria-label={`Highlight label ${label.num}: ${label.title}`}
                      className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md transition-transform ${
                        activePin === label.num
                          ? 'scale-125 bg-[var(--accent-violet)] text-white'
                          : 'bg-[#0284c7] text-white'
                      }`}
                    >
                      {label.num}
                    </button>
                  ) : null
                )}
              </>
            )}
          </div>
        )}

        {labels.length > 0 && (
          <div className="space-y-1.5 border-t border-[var(--border-hairline)] p-3.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Diagram Key ({labels.length} labels)
            </p>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {labels.map((label) => {
                const selected = activePin === label.num;
                return (
                  <button
                    key={label.num}
                    type="button"
                    onClick={() => setActivePin(selected ? null : label.num)}
                    className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                      selected
                        ? 'border-[var(--accent-cyan)] bg-[var(--accent-cyan-tint)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface-sub)]'
                    }`}
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent-cyan)] text-[10px] font-extrabold tabular-nums text-[var(--accent-cyan-fg)]">
                      {label.num}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-[var(--text-primary)]">
                        {label.title}
                      </span>
                      {label.detail && (
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--text-secondary)]">
                          {label.detail}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {data.caption && (
          <figcaption className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            {data.caption}
          </figcaption>
        )}
      </figure>

      {zoomOpen && data.image && (
        <DiagramZoomModal
          title={data.title ?? 'Labeled Study Diagram'}
          caption={data.caption}
          imageUrl={data.image}
          labels={labels}
          defaultPaper={paperBack}
          onClose={() => setZoomOpen(false)}
        />
      )}
    </>
  );
}

export function FlowDiagramCard({ data }: { data: FlowDiagramData }) {
  const isHorizontal = data.direction === 'horizontal';
  return (
    <figure className="overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
      {(data.title || data.discipline) && (
        <div className="border-b border-[var(--border-hairline)] px-4 py-3">
          {data.discipline && (
            <span className="inline-block rounded-full bg-[var(--accent-cyan-tint)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--accent-cyan)]">
              {data.discipline}
            </span>
          )}
          {data.title && (
            <p className="mt-1 font-heading text-sm font-bold text-[var(--text-primary)]">
              {data.title}
            </p>
          )}
        </div>
      )}

      <div
        className={`p-4 ${
          isHorizontal
            ? 'no-scrollbar flex items-stretch gap-2 overflow-x-auto'
            : 'flex flex-col items-stretch gap-1.5'
        }`}
      >
        {data.steps.map((step, index) => {
          const toneBorder =
            step.tone === 'violet'
              ? 'border-[var(--accent-violet)]/50 bg-[var(--accent-violet-tint)]'
              : step.tone === 'positive'
                ? 'border-[var(--accent-positive)]/50 bg-[var(--accent-positive-tint)]'
                : 'border-[var(--accent-cyan)]/50 bg-[var(--accent-cyan-tint)]';
          const badgeBg =
            step.tone === 'violet'
              ? 'bg-[var(--accent-violet)] text-[var(--accent-violet-fg)]'
              : step.tone === 'positive'
                ? 'bg-[var(--accent-positive)] text-[#01131a]'
                : 'bg-[var(--accent-cyan)] text-[var(--accent-cyan-fg)]';
          return (
            <React.Fragment key={index}>
              <div
                className={`rounded-xl border p-3 ${toneBorder} ${
                  isHorizontal ? 'w-[180px] shrink-0' : 'w-full'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${badgeBg}`}
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-heading text-[13.5px] font-bold text-[var(--text-primary)]">
                      {step.title}
                    </p>
                    {step.detail && (
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {step.detail}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              {index < data.steps.length - 1 && (
                <div className="flex shrink-0 items-center justify-center text-[var(--text-muted)]">
                  {isHorizontal ? (
                    <ArrowRight className="h-4 w-4" strokeWidth={2.2} />
                  ) : (
                    <ArrowDown className="h-4 w-4" strokeWidth={2.2} />
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {data.caption && (
        <figcaption className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface-sub)] px-4 py-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
          {data.caption}
        </figcaption>
      )}
    </figure>
  );
}
