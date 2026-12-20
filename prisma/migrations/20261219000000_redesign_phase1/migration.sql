-- Jotta Redesign Phase 1 — Controlled Additive Migration
-- Preserves all existing student accounts, profiles, payments, courses, topics, quiz scores, and yard messages.
-- RECOMMENDED BEFORE PRODUCTION:
--   1. Take a full PostgreSQL backup (e.g. pg_dump or Neon/Supabase snapshot).
--   2. Apply and verify against a staging/preview database first.
--   3. Apply via `npx prisma migrate deploy` (after baselining initial schema if not yet tracked).

-- 1. New Enums
DO $$ BEGIN
  CREATE TYPE "UpdateCategory" AS ENUM ('EXAM', 'DEADLINE', 'CAMPUS', 'LIBRARY');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "ConversationType" AS ENUM ('DM', 'UNIVERSITY', 'DEPARTMENT', 'COURSE', 'STUDY_GROUP');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "MemberRole" AS ENUM ('MEMBER', 'MODERATOR', 'OWNER');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "ModerationTargetType" AS ENUM ('YARD_MESSAGE', 'CHAT_MESSAGE', 'USER');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "ModerationReportStatus" AS ENUM ('OPEN', 'REVIEWED', 'DISMISSED');
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- 2. Additive Profile Columns (safe defaults; zero data loss)
ALTER TABLE "Profile"
  ADD COLUMN IF NOT EXISTS "bio" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "lastLevelChangeAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "levelChangePeriodKey" TEXT,
  ADD COLUMN IF NOT EXISTS "levelChangeCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3);

-- 3. BlitzAttempt (consistent server-side Fact or Cap scoring & rankings)
CREATE TABLE IF NOT EXISTS "BlitzAttempt" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "cardId" TEXT NOT NULL,
  "dayKey" TEXT NOT NULL,
  "pickedFact" BOOLEAN NOT NULL,
  "isCorrect" BOOLEAN NOT NULL,
  "pointsAwarded" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BlitzAttempt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "BlitzAttempt_userId_cardId_dayKey_key" ON "BlitzAttempt"("userId", "cardId", "dayKey");
CREATE INDEX IF NOT EXISTS "BlitzAttempt_dayKey_userId_idx" ON "BlitzAttempt"("dayKey", "userId");

-- 4. CampusUpdate (DB-backed school-specific student notices)
CREATE TABLE IF NOT EXISTS "CampusUpdate" (
  "id" TEXT NOT NULL,
  "schoolId" TEXT,
  "schoolShort" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'Academic Notice',
  "category" "UpdateCategory" NOT NULL DEFAULT 'CAMPUS',
  "title" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "isPinned" BOOLEAN NOT NULL DEFAULT false,
  "likes" INTEGER NOT NULL DEFAULT 0,
  "likedBy" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "bookmarkedBy" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "authorId" TEXT,
  "isPublished" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CampusUpdate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CampusUpdate_schoolShort_isPinned_createdAt_idx" ON "CampusUpdate"("schoolShort", "isPinned", "createdAt");

-- 5. Conversation, ConversationMember, ChatMessage (The Yard genuine messaging)
CREATE TABLE IF NOT EXISTS "Conversation" (
  "id" TEXT NOT NULL,
  "type" "ConversationType" NOT NULL,
  "title" TEXT,
  "slug" TEXT,
  "description" TEXT,
  "schoolId" TEXT,
  "schoolShort" TEXT,
  "department" TEXT,
  "courseCode" TEXT,
  "isPublic" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "Conversation_slug_key" ON "Conversation"("slug");
CREATE INDEX IF NOT EXISTS "Conversation_type_schoolShort_isActive_idx" ON "Conversation"("type", "schoolShort", "isActive");

CREATE TABLE IF NOT EXISTS "ConversationMember" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" "MemberRole" NOT NULL DEFAULT 'MEMBER',
  "lastReadAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "isMuted" BOOLEAN NOT NULL DEFAULT false,
  "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ConversationMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ConversationMember_conversationId_userId_key" ON "ConversationMember"("conversationId", "userId");
CREATE INDEX IF NOT EXISTS "ConversationMember_userId_lastReadAt_idx" ON "ConversationMember"("userId", "lastReadAt");

CREATE TABLE IF NOT EXISTS "ChatMessage" (
  "id" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "clientMessageId" TEXT,
  "content" TEXT NOT NULL,
  "replyToId" TEXT,
  "reactions" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "isDeleted" BOOLEAN NOT NULL DEFAULT false,
  "deletedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ChatMessage_conversationId_clientMessageId_key" ON "ChatMessage"("conversationId", "clientMessageId");
CREATE INDEX IF NOT EXISTS "ChatMessage_conversationId_createdAt_idx" ON "ChatMessage"("conversationId", "createdAt");

-- 6. Moderation & Safety (blocks, reports, rate limiting)
CREATE TABLE IF NOT EXISTS "UserBlock" (
  "id" TEXT NOT NULL,
  "blockerId" TEXT NOT NULL,
  "blockedId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "UserBlock_blockerId_blockedId_key" ON "UserBlock"("blockerId", "blockedId");

CREATE TABLE IF NOT EXISTS "ContentReport" (
  "id" TEXT NOT NULL,
  "reporterId" TEXT NOT NULL,
  "targetType" "ModerationTargetType" NOT NULL,
  "targetId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "details" TEXT,
  "status" "ModerationReportStatus" NOT NULL DEFAULT 'OPEN',
  "resolvedBy" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContentReport_status_createdAt_idx" ON "ContentReport"("status", "createdAt");

CREATE TABLE IF NOT EXISTS "RateLimitEvent" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RateLimitEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "RateLimitEvent_userId_action_createdAt_idx" ON "RateLimitEvent"("userId", "action", "createdAt");

-- 7. Foreign Keys (guarded so reruns are safe)
DO $$ BEGIN
  ALTER TABLE "BlitzAttempt" ADD CONSTRAINT "BlitzAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "BlitzAttempt" ADD CONSTRAINT "BlitzAttempt_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "BlitzCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "CampusUpdate" ADD CONSTRAINT "CampusUpdate_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "CampusUpdate" ADD CONSTRAINT "CampusUpdate_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "ConversationMember" ADD CONSTRAINT "ConversationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "ChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
  ALTER TABLE "UserBlock" ADD CONSTRAINT "UserBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "ContentReport" ADD CONSTRAINT "ContentReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  ALTER TABLE "RateLimitEvent" ADD CONSTRAINT "RateLimitEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
