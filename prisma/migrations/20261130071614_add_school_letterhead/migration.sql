-- AlterEnum
ALTER TYPE "FileScope" ADD VALUE 'SCHOOL_LOGO';

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "address" TEXT,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "letterheadSubtitle" TEXT,
ADD COLUMN     "logoFileId" TEXT,
ADD COLUMN     "npsn" TEXT,
ADD COLUMN     "phone" TEXT,
ADD COLUMN     "principalName" TEXT;

-- AddForeignKey
ALTER TABLE "School" ADD CONSTRAINT "School_logoFileId_fkey" FOREIGN KEY ("logoFileId") REFERENCES "FileAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
