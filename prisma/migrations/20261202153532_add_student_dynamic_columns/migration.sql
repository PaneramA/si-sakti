-- AlterTable
ALTER TABLE "School" ADD COLUMN     "studentCustomColumns" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "customData" JSONB NOT NULL DEFAULT '{}',
ALTER COLUMN "birthDate" DROP NOT NULL;
