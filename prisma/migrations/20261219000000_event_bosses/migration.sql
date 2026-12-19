-- CreateTable
CREATE TABLE "event_notices" (
    "id" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3),
    "ends_at" TIMESTAMP(3),
    "text" TEXT,
    "seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_notices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_bosses" (
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "cycle" TEXT NOT NULL DEFAULT 'weekly',
    "difficulties" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMP(3),
    "notice_id" INTEGER,
    "notice_title" TEXT,
    "notice_url" TEXT,
    "matched_at" TIMESTAMP(3),

    CONSTRAINT "event_bosses_pkey" PRIMARY KEY ("key")
);
