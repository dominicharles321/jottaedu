-- Additive migration: ensure Course.department exists with safe default (zero data loss).
-- Preserves all existing courses and topics.
ALTER TABLE "Course"
  ADD COLUMN IF NOT EXISTS "department" TEXT NOT NULL DEFAULT '';
