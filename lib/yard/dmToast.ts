export interface UnreadMessagePreview {
  messageId: string;
  conversationId: string;
  conversationType: 'DM' | 'GROUP' | 'SCHOOL' | 'DEPARTMENT';
  conversationTitle: string | null;
  senderUserId: string;
  senderNickname: string;
  senderSchool: string;
  senderAvatarUrl: string | null;
  preview: string;
  createdAt: string;
}

export function shouldShowDmToast(input: {
  activeTab: string;
  latestUnread: UnreadMessagePreview | null;
  baselineInitialized: boolean;
  seenMessageIds: ReadonlySet<string>;
}): boolean {
  if (!input.baselineInitialized) return false;
  if (input.activeTab === 'yard') return false;
  if (!input.latestUnread || !input.latestUnread.messageId) return false;
  if (input.seenMessageIds.has(input.latestUnread.messageId)) return false;
  return true;
}

export function formatCampusTickerMeta(params: {
  rankIndex: number;
  points: number;
  leaderPoints: number;
}): string {
  if (params.leaderPoints <= 0) return 'New season';
  if (params.rankIndex === 0) return 'Leading';
  const behind = Math.max(0, params.leaderPoints - params.points);
  if (behind === 0) return 'Tied #1';
  return `-${behind.toLocaleString()} to #1`;
}
