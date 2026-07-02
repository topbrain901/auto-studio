-- CreateTable
CREATE TABLE "CompanyValidation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "isValid" BOOLEAN NOT NULL,
    "confidence" DOUBLE PRECISION,
    "domain" TEXT,
    "jobUrl" TEXT,
    "source" TEXT NOT NULL DEFAULT 'extension',
    "reason" TEXT,
    "details" JSONB,
    "validatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyValidation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyValidation_userId_idx" ON "CompanyValidation"("userId");

-- CreateIndex
CREATE INDEX "CompanyValidation_normalizedName_idx" ON "CompanyValidation"("normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyValidation_userId_normalizedName_key" ON "CompanyValidation"("userId", "normalizedName");

-- AddForeignKey
ALTER TABLE "CompanyValidation" ADD CONSTRAINT "CompanyValidation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
