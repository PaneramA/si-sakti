-- CreateEnum
CREATE TYPE "LearningObjectiveElement" AS ENUM ('NILAI_AGAMA_DAN_BUDI_PEKERTI', 'JATI_DIRI', 'DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI');

-- CreateEnum
CREATE TYPE "RphPlanLabel" AS ENUM ('RPH', 'RPPH', 'MODUL_AJAR');

-- CreateEnum
CREATE TYPE "RphPlanStatus" AS ENUM ('DRAFT', 'READY', 'DONE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "LearningGroup" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ageBand" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningObjective" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "element" "LearningObjectiveElement" NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningObjective_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RphTemplate" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "planLabel" "RphPlanLabel" NOT NULL,
    "theme" TEXT NOT NULL,
    "subtheme" TEXT NOT NULL,
    "opening" TEXT NOT NULL,
    "mainActivities" TEXT NOT NULL,
    "closing" TEXT NOT NULL,
    "materials" TEXT NOT NULL,
    "assessmentFocus" TEXT NOT NULL,
    "assessmentTechniques" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RphTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RphPlan" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "learningGroupId" TEXT NOT NULL,
    "creatorMembershipId" TEXT NOT NULL,
    "templateId" TEXT,
    "date" DATE NOT NULL,
    "session" TEXT NOT NULL DEFAULT 'Pagi',
    "planLabel" "RphPlanLabel" NOT NULL,
    "theme" TEXT NOT NULL,
    "subtheme" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "opening" TEXT NOT NULL,
    "mainActivities" TEXT NOT NULL,
    "closing" TEXT NOT NULL,
    "materials" TEXT NOT NULL,
    "assessmentFocus" TEXT NOT NULL,
    "assessmentTechniques" TEXT NOT NULL,
    "status" "RphPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "reflectionSuccess" TEXT,
    "reflectionResponse" TEXT,
    "reflectionFollowUp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RphPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RphPlanObjective" (
    "planId" TEXT NOT NULL,
    "objectiveId" TEXT NOT NULL,

    CONSTRAINT "RphPlanObjective_pkey" PRIMARY KEY ("planId","objectiveId")
);

-- CreateIndex
CREATE INDEX "LearningGroup_schoolId_idx" ON "LearningGroup"("schoolId");

-- CreateIndex
CREATE INDEX "LearningObjective_schoolId_idx" ON "LearningObjective"("schoolId");

-- CreateIndex
CREATE INDEX "RphTemplate_schoolId_idx" ON "RphTemplate"("schoolId");

-- CreateIndex
CREATE INDEX "RphPlan_schoolId_date_idx" ON "RphPlan"("schoolId", "date");

-- CreateIndex
CREATE INDEX "RphPlan_creatorMembershipId_date_idx" ON "RphPlan"("creatorMembershipId", "date");

-- CreateIndex
CREATE INDEX "RphPlan_learningGroupId_idx" ON "RphPlan"("learningGroupId");

-- CreateIndex
CREATE INDEX "RphPlan_templateId_idx" ON "RphPlan"("templateId");

-- CreateIndex
CREATE UNIQUE INDEX "RphPlan_schoolId_learningGroupId_date_session_key" ON "RphPlan"("schoolId", "learningGroupId", "date", "session");

-- CreateIndex
CREATE INDEX "RphPlanObjective_objectiveId_idx" ON "RphPlanObjective"("objectiveId");

-- AddForeignKey
ALTER TABLE "LearningGroup" ADD CONSTRAINT "LearningGroup_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningObjective" ADD CONSTRAINT "LearningObjective_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphTemplate" ADD CONSTRAINT "RphTemplate_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_learningGroupId_fkey" FOREIGN KEY ("learningGroupId") REFERENCES "LearningGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_creatorMembershipId_fkey" FOREIGN KEY ("creatorMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlan" ADD CONSTRAINT "RphPlan_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "RphTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlanObjective" ADD CONSTRAINT "RphPlanObjective_planId_fkey" FOREIGN KEY ("planId") REFERENCES "RphPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphPlanObjective" ADD CONSTRAINT "RphPlanObjective_objectiveId_fkey" FOREIGN KEY ("objectiveId") REFERENCES "LearningObjective"("id") ON DELETE CASCADE ON UPDATE CASCADE;
