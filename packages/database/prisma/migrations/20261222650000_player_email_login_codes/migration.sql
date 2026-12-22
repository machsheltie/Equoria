-- Equoria-7gsqq: optional emailed sign-in codes for ordinary players.
-- Staff check-in codes and trusted devices remain separate and unchanged.

ALTER TABLE "User"
  ADD COLUMN "emailLoginCodeEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "player_login_codes" (
  "id" SERIAL NOT NULL,
  "userId" TEXT NOT NULL,
  "challengeHash" VARCHAR(64) NOT NULL,
  "codeHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "retiredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "player_login_codes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "player_login_codes_challengeHash_key"
  ON "player_login_codes"("challengeHash");
CREATE INDEX "player_login_codes_userId_createdAt_idx"
  ON "player_login_codes"("userId", "createdAt" DESC);
CREATE INDEX "player_login_codes_expiresAt_idx"
  ON "player_login_codes"("expiresAt");
CREATE INDEX "player_login_codes_usedAt_idx"
  ON "player_login_codes"("usedAt");

ALTER TABLE "player_login_codes"
  ADD CONSTRAINT "player_login_codes_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
