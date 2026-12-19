'use client';

import { useState } from 'react';
import { ArrowBigUp, BadgeCheck, Check, Flame, MessageCircle, Repeat2, Share2 } from 'lucide-react';

export interface PostRowData {
  id: string;
  nickname: string;
  school: string;
  level: string;
  verified: boolean;
  text: string;
  time: string;
  upvotes: number;
  hasUpvoted: boolean;
  replyCount: number;
}

interface PostRowProps {
  post: PostRowData;
  reposts: number;
  hasReposted: boolean;
  reaction: 'fire' | 'hundred' | null;
  copied: boolean;
  onUpvote: (id: string) => void;
  onRepost: (id: string) => void;
  onReply: (id: string) => void;
  onReact: (id: string, reaction: 'fire' | 'hundred') => void;
  onShare: (id: string) => void;
}

const ACTION = 'press inline-flex h-8 min-w-8 items-center gap-1 rounded-full px-2 text-xs font-semibold tabular-nums';

export function PostRow({
  post,
  reposts,
  hasReposted,
  reaction,
  copied,
  onUpvote,
  onRepost,
  onReply,
  onReact,
  onShare,
}: PostRowProps) {
  const [burst, setBurst] = useState<{ key: number; kind: 'fire' | 'hundred' } | null>(null);
  const initials = post.nickname.replace(/^@/, '').slice(0, 2).toUpperCase();

  const react = (kind: 'fire' | 'hundred') => {
    onReact(post.id, kind);
    const key = Date.now();
    setBurst({ key, kind });
    window.setTimeout(() => setBurst((current) => (current?.key === key ? null : current)), 700);
  };

  return (
    <article className="flex gap-3 border-b border-line px-4 py-3.5">
      <div className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-neon-tint font-heading text-xs font-extrabold text-neon">
        {initials}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="truncate font-bold text-fg">@{post.nickname.replace(/^@/, '')}</span>
          {post.verified && (
            <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-neon" strokeWidth={2.2} aria-label="Verified" />
          )}
          <span className="shrink-0 rounded-full bg-violet-tint px-2 py-0.5 text-[11px] font-semibold text-violet">
            {post.school} · {post.level}
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-fg-3">{post.time}</span>
        </div>

        <p className="mt-1.5 break-words text-[15px] leading-relaxed text-fg">{post.text}</p>

        <div className="relative -ml-2 mt-1.5 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onUpvote(post.id)}
            aria-pressed={post.hasUpvoted}
            aria-label={post.hasUpvoted ? 'Remove upvote' : 'Upvote'}
            className={`${ACTION} ${post.hasUpvoted ? 'bg-neon-tint text-neon' : 'text-fg-2'}`}
          >
            <ArrowBigUp className={`h-[18px] w-[18px] ${post.hasUpvoted ? 'fill-current' : ''}`} strokeWidth={2} />
            {post.upvotes}
          </button>
          <button
            type="button"
            onClick={() => onRepost(post.id)}
            aria-pressed={hasReposted}
            aria-label={hasReposted ? 'Undo repost' : 'Repost'}
            className={`${ACTION} ${hasReposted ? 'text-neon' : 'text-fg-2'}`}
          >
            <Repeat2 className="h-[18px] w-[18px]" strokeWidth={hasReposted ? 2.6 : 2} />
            {reposts}
          </button>
          <button type="button" onClick={() => onReply(post.id)} aria-label="Reply" className={`${ACTION} text-fg-2`}>
            <MessageCircle className="h-4 w-4" strokeWidth={2} />
            {post.replyCount}
          </button>

          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => react('fire')}
              aria-pressed={reaction === 'fire'}
              aria-label="React with fire"
              className={`${ACTION} ${reaction === 'fire' ? 'text-neon' : 'text-fg-2'}`}
            >
              <Flame className={`h-4 w-4 ${reaction === 'fire' ? 'fill-current' : ''}`} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => react('hundred')}
              aria-pressed={reaction === 'hundred'}
              aria-label="React with 100"
              className={`${ACTION} ${reaction === 'hundred' ? 'text-violet' : 'text-fg-2'} font-extrabold`}
            >
              100
            </button>
            {burst && (
              <span className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2" aria-hidden="true">
                {[-18, -8, 0, 8, 18].map((dx, i) => (
                  <Flame
                    key={`${burst.key}-${i}`}
                    className={`anim-burst absolute h-3 w-3 ${burst.kind === 'fire' ? 'text-neon' : 'text-violet'}`}
                    style={{ ['--dx' as string]: `${dx}px`, left: dx, animationDelay: `${i * 30}ms` }}
                    fill="currentColor"
                  />
                ))}
              </span>
            )}
          </div>

          <button type="button" onClick={() => onShare(post.id)} aria-label="Share post" className={`${ACTION} text-fg-2`}>
            {copied ? <Check className="h-4 w-4 text-neon" strokeWidth={2.4} /> : <Share2 className="h-4 w-4" strokeWidth={2} />}
          </button>
        </div>
      </div>
    </article>
  );
}
