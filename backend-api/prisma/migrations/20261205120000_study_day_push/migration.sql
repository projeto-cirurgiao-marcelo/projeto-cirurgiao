ALTER TABLE "users" ADD COLUMN "dailyGoalMinutes" INTEGER,
ADD COLUMN "pushRoutine" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "pushStreak" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "user_study_days" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "firstStudyAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastCreditAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "goalMetAt" TIMESTAMP(3),
    CONSTRAINT "user_study_days_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "push_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "push_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "push_logs" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "localDate" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "push_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "user_study_days_userId_localDate_key" ON "user_study_days"("userId", "localDate");
CREATE INDEX "user_study_days_lastCreditAt_idx" ON "user_study_days"("lastCreditAt");
CREATE UNIQUE INDEX "push_tokens_token_key" ON "push_tokens"("token");
CREATE UNIQUE INDEX "push_tokens_userId_deviceId_key" ON "push_tokens"("userId", "deviceId");
CREATE UNIQUE INDEX "push_logs_userId_category_localDate_key" ON "push_logs"("userId", "category", "localDate");

ALTER TABLE "user_study_days" ADD CONSTRAINT "user_study_days_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
