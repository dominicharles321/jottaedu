-- Jotta Redesign Phase 3 — Additive Yard Trending & Image Posts Migration
-- Preserves all existing YardMessage rows and student data. No DMs added.

ALTER TABLE "YardMessage"
  ADD COLUMN IF NOT EXISTS "imageUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "tag" TEXT,
  ADD COLUMN IF NOT EXISTS "mediaId" TEXT;

CREATE INDEX IF NOT EXISTS "YardMessage_isDeleted_parentId_createdAt_idx"
  ON "YardMessage"("isDeleted", "parentId", "createdAt");

CREATE TABLE IF NOT EXISTS "YardMedia" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "dataBase64" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "width" INTEGER,
  "height" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "YardMedia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "YardMedia_userId_createdAt_idx" ON "YardMedia"("userId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "YardMedia"
    ADD CONSTRAINT "YardMedia_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; END $$;
