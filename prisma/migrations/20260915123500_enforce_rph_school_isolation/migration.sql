-- DropForeignKey
ALTER TABLE "RphPlan" DROP CONSTRAINT "RphPlan_creatorMembershipId_fkey";

-- DropForeignKey
ALTER TABLE "RphPlan" DROP CONSTRAINT "RphPlan_learningGroupId_fkey";

-- DropForeignKey
ALTER TABLE "RphPlan" DROP CONSTRAINT "RphPlan_templateId_fkey";

-- DropForeignKey
ALTER TABLE "RphPlanObjective" DROP CONSTRAINT "RphPlanObjective_objectiveId_fkey";

-- DropForeignKey
ALTER TABLE "RphPlanObjective" DROP CONSTRAINT "RphPlanObjective_planId_fkey";

-- DropIndex
DROP INDEX "LearningGroup_schoolId_idx";

-- DropIndex
DROP INDEX "LearningObjective_schoolId_idx";

-- DropIndex
DROP INDEX "RphTemplate_schoolId_idx";

-- AlterTable
ALTER TABLE "RphPlanObjective" ADD COLUMN "schoolId" TEXT;

UPDATE "RphPlanObjective" AS objective
SET "schoolId" = plan."schoolId"
FROM "RphPlan" AS plan
WHERE objective."planId" = plan."id";

ALTER TABLE "RphPlanObjective" ALTER COLUMN "schoolId" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "LearningGroup_schoolId_id_key" ON "LearningGroup"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LearningObjective_schoolId_id_key" ON "LearningObjective"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RphPlan_schoolId_id_key" ON "RphPlan"("schoolId", "id");

-- CreateIndex
CREATE INDEX "RphPlanObjective_schoolId_planId_idx" ON "RphPlanObjective"("schoolId", "planId");

-- CreateIndex
CREATE UNIQUE INDEX "RphTemplate_schoolId_id_key" ON "RphTemplate"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolMembership_schoolId_id_key" ON "SchoolMembership"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_schoolId_learningGroupId_fkey" FOREIGN KEY ("schoolId", "learningGroupId") REFERENCES "LearningGroup"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_schoolId_creatorMembershipId_fkey" FOREIGN KEY ("schoolId", "creatorMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_schoolId_templateId_fkey" FOREIGN KEY ("schoolId", "templateId") REFERENCES "RphTemplate"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlanObjective" ADD CONSTRAINT "RphPlanObjective_schoolId_planId_fkey" FOREIGN KEY ("schoolId", "planId") REFERENCES "RphPlan"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlanObjective" ADD CONSTRAINT "RphPlanObjective_schoolId_objectiveId_fkey" FOREIGN KEY ("schoolId", "objectiveId") REFERENCES "LearningObjective"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
