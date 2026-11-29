-- AlterTable
ALTER TABLE "User" ADD COLUMN "activeSchoolId" TEXT;

-- CreateIndex
CREATE INDEX "User_activeSchoolId_idx" ON "User"("activeSchoolId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_activeSchoolId_fkey" FOREIGN KEY ("activeSchoolId") REFERENCES "School"("id") ON DELETE SET NULL ON UPDATE CASCADE;
