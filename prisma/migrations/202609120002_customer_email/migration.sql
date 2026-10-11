ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" TIMESTAMP(3), ADD COLUMN "authVersion" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "verifyTokenHash" TEXT, ADD COLUMN "verifyExpiresAt" TIMESTAMP(3), ADD COLUMN "resetTokenHash" TEXT, ADD COLUMN "resetExpiresAt" TIMESTAMP(3), ADD COLUMN "emailSentAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "User_verifyTokenHash_key" ON "User"("verifyTokenHash");
CREATE UNIQUE INDEX "User_resetTokenHash_key" ON "User"("resetTokenHash");
