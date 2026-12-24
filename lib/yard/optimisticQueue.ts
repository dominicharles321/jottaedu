import type { ChatMessage } from '@/components/shell/types';
import type { CacheableThreadBubble } from '@/lib/yard/chatCache';

export function makeOptimisticId(prefix = 'temp'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function replaceOptimisticBubble(
  messages: CacheableThreadBubble[],
  clientMessageId: string,
  confirmed: CacheableThreadBubble
): CacheableThreadBubble[] {
  let replaced = false;
  const next: CacheableThreadBubble[] = [];
  for (const msg of messages) {
    const matchesClient = msg.clientMessageId === clientMessageId || msg.id === `temp-${clientMessageId}`;
    if (matchesClient) {
      if (!replaced) {
        next.push(confirmed);
        replaced = true;
      }
      continue;
    }
    if (msg.id === confirmed.id) {
      if (!replaced) {
        next.push(confirmed);
        replaced = true;
      }
      continue;
    }
    next.push(msg);
  }
  return replaced ? next : [...next, confirmed];
}

export function removeOptimisticBubble(
  messages: CacheableThreadBubble[],
  clientMessageId: string
): CacheableThreadBubble[] {
  return messages.filter(
    (msg) => msg.clientMessageId !== clientMessageId && msg.id !== `temp-${clientMessageId}`
  );
}

export function replaceOptimisticPost(
  posts: ChatMessage[],
  tempId: string,
  confirmed: ChatMessage
): ChatMessage[] {
  let replaced = false;
  const next: ChatMessage[] = [];
  for (const post of posts) {
    if (post.id === tempId) {
      if (!replaced) {
        next.push(confirmed);
        replaced = true;
      }
      continue;
    }
    if (post.id === confirmed.id) {
      if (!replaced) {
        next.push(confirmed);
        replaced = true;
      }
      continue;
    }
    next.push(post);
  }
  return replaced ? next : [confirmed, ...next];
}

export function removeOptimisticPost(
  posts: ChatMessage[],
  tempId: string
): ChatMessage[] {
  return posts.filter((post) => post.id !== tempId);
}

export function appendOptimisticReply(
  posts: ChatMessage[],
  parentId: string,
  reply: ChatMessage
): ChatMessage[] {
  return posts.map((post) => {
    if (post.id === parentId) {
      return {
        ...post,
        replyCount: (post.replyCount ?? post.replies.length) + 1,
        replies: [...post.replies, reply],
      };
    }
    if (post.replies.length === 0) return post;
    const nested = appendOptimisticReply(post.replies, parentId, reply);
    return nested === post.replies ? post : { ...post, replies: nested };
  });
}

export function replaceOptimisticReply(
  posts: ChatMessage[],
  parentId: string,
  tempId: string,
  confirmed: ChatMessage
): ChatMessage[] {
  return posts.map((post) => {
    if (post.id === parentId) {
      const nextReplies = replaceOptimisticPost(post.replies, tempId, confirmed);
      return {
        ...post,
        replies: nextReplies,
      };
    }
    if (post.replies.length === 0) return post;
    const nested = replaceOptimisticReply(post.replies, parentId, tempId, confirmed);
    return nested === post.replies ? post : { ...post, replies: nested };
  });
}

export function removeOptimisticReply(
  posts: ChatMessage[],
  parentId: string,
  tempId: string
): ChatMessage[] {
  return posts.map((post) => {
    if (post.id === parentId) {
      const filtered = post.replies.filter((r) => r.id !== tempId);
      const removed = filtered.length !== post.replies.length;
      return {
        ...post,
        replyCount: removed
          ? Math.max(filtered.length, (post.replyCount ?? post.replies.length) - 1)
          : post.replyCount,
        replies: filtered,
      };
    }
    if (post.replies.length === 0) return post;
    const nested = removeOptimisticReply(post.replies, parentId, tempId);
    return nested === post.replies ? post : { ...post, replies: nested };
  });
}

export function preloadImageUrl(url: string, timeoutMs = 4000): Promise<void> {
  if (typeof window === 'undefined' || typeof Image === 'undefined' || !url) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = window.setTimeout(done, timeoutMs);
    const img = new Image();
    img.onload = () => {
      window.clearTimeout(timer);
      done();
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done();
    };
    img.src = url;
  });
}
