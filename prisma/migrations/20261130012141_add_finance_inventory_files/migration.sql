-- CreateEnum
CREATE TYPE "BillStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'TRANSFER');

-- CreateEnum
CREATE TYPE "CashDirection" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('POSTED', 'VOID');

-- CreateEnum
CREATE TYPE "InventoryCondition" AS ENUM ('GOOD', 'NEEDS_MAINTENANCE', 'DAMAGED');

-- CreateEnum
CREATE TYPE "FileScope" AS ENUM ('RPH_ATTACHMENT', 'FINANCE_RECEIPT_PROOF', 'INVENTORY_PHOTO');

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "maxUploadBytes" INTEGER NOT NULL DEFAULT 10485760,
ADD COLUMN     "storageQuotaBytes" BIGINT NOT NULL DEFAULT 1073741824;

-- CreateTable
CREATE TABLE "FileAsset" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "uploaderMembershipId" TEXT NOT NULL,
    "scope" "FileScope" NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FileAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RphAttachment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RphAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentBill" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidAmount" INTEGER NOT NULL DEFAULT 0,
    "dueDate" DATE,
    "status" "BillStatus" NOT NULL DEFAULT 'UNPAID',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentBill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "billId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "recordedByMembershipId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "paidAt" DATE NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "idempotencyKey" TEXT,
    "status" "TransactionStatus" NOT NULL DEFAULT 'POSTED',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByMembershipId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptRecord" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceiptRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashTransaction" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "recordedByMembershipId" TEXT NOT NULL,
    "direction" "CashDirection" NOT NULL,
    "category" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "occurredAt" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "idempotencyKey" TEXT,
    "attachmentFileId" TEXT,
    "status" "TransactionStatus" NOT NULL DEFAULT 'POSTED',
    "voidReason" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidedByMembershipId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CashTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryItem" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "acquiredAt" DATE,
    "condition" "InventoryCondition" NOT NULL DEFAULT 'GOOD',
    "notes" TEXT NOT NULL DEFAULT '',
    "photoFileId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InventoryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMaintenanceLog" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "recordedByMembershipId" TEXT NOT NULL,
    "previousCondition" "InventoryCondition" NOT NULL,
    "newCondition" "InventoryCondition" NOT NULL,
    "note" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMaintenanceLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FileAsset_schoolId_archivedAt_idx" ON "FileAsset"("schoolId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "FileAsset_schoolId_id_key" ON "FileAsset"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FileAsset_schoolId_storageKey_key" ON "FileAsset"("schoolId", "storageKey");

-- CreateIndex
CREATE INDEX "RphAttachment_schoolId_planId_idx" ON "RphAttachment"("schoolId", "planId");

-- CreateIndex
CREATE UNIQUE INDEX "RphAttachment_schoolId_id_key" ON "RphAttachment"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "RphAttachment_planId_fileId_key" ON "RphAttachment"("planId", "fileId");

-- CreateIndex
CREATE INDEX "StudentBill_schoolId_status_periodYear_periodMonth_idx" ON "StudentBill"("schoolId", "status", "periodYear", "periodMonth");

-- CreateIndex
CREATE UNIQUE INDEX "StudentBill_schoolId_id_key" ON "StudentBill"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "StudentBill_schoolId_studentId_periodYear_periodMonth_title_key" ON "StudentBill"("schoolId", "studentId", "periodYear", "periodMonth", "title");

-- CreateIndex
CREATE INDEX "Payment_schoolId_paidAt_idx" ON "Payment"("schoolId", "paidAt");

-- CreateIndex
CREATE INDEX "Payment_billId_idx" ON "Payment"("billId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_schoolId_id_key" ON "Payment"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_schoolId_idempotencyKey_key" ON "Payment"("schoolId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptRecord_schoolId_id_key" ON "ReceiptRecord"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptRecord_schoolId_paymentId_key" ON "ReceiptRecord"("schoolId", "paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptRecord_schoolId_receiptNumber_key" ON "ReceiptRecord"("schoolId", "receiptNumber");

-- CreateIndex
CREATE INDEX "CashTransaction_schoolId_occurredAt_direction_idx" ON "CashTransaction"("schoolId", "occurredAt", "direction");

-- CreateIndex
CREATE UNIQUE INDEX "CashTransaction_schoolId_id_key" ON "CashTransaction"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CashTransaction_schoolId_idempotencyKey_key" ON "CashTransaction"("schoolId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "InventoryItem_schoolId_condition_category_idx" ON "InventoryItem"("schoolId", "condition", "category");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_schoolId_id_key" ON "InventoryItem"("schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryItem_schoolId_code_key" ON "InventoryItem"("schoolId", "code");

-- CreateIndex
CREATE INDEX "InventoryMaintenanceLog_schoolId_itemId_recordedAt_idx" ON "InventoryMaintenanceLog"("schoolId", "itemId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryMaintenanceLog_schoolId_id_key" ON "InventoryMaintenanceLog"("schoolId", "id");

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FileAsset" ADD CONSTRAINT "FileAsset_schoolId_uploaderMembershipId_fkey" FOREIGN KEY ("schoolId", "uploaderMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphAttachment" ADD CONSTRAINT "RphAttachment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphAttachment" ADD CONSTRAINT "RphAttachment_schoolId_planId_fkey" FOREIGN KEY ("schoolId", "planId") REFERENCES "RphPlan"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RphAttachment" ADD CONSTRAINT "RphAttachment_schoolId_fileId_fkey" FOREIGN KEY ("schoolId", "fileId") REFERENCES "FileAsset"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentBill" ADD CONSTRAINT "StudentBill_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentBill" ADD CONSTRAINT "StudentBill_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_billId_fkey" FOREIGN KEY ("schoolId", "billId") REFERENCES "StudentBill"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_studentId_fkey" FOREIGN KEY ("schoolId", "studentId") REFERENCES "Student"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_schoolId_voidedByMembershipId_fkey" FOREIGN KEY ("schoolId", "voidedByMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptRecord" ADD CONSTRAINT "ReceiptRecord_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptRecord" ADD CONSTRAINT "ReceiptRecord_schoolId_paymentId_fkey" FOREIGN KEY ("schoolId", "paymentId") REFERENCES "Payment"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_schoolId_voidedByMembershipId_fkey" FOREIGN KEY ("schoolId", "voidedByMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_schoolId_attachmentFileId_fkey" FOREIGN KEY ("schoolId", "attachmentFileId") REFERENCES "FileAsset"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryItem" ADD CONSTRAINT "InventoryItem_schoolId_photoFileId_fkey" FOREIGN KEY ("schoolId", "photoFileId") REFERENCES "FileAsset"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMaintenanceLog" ADD CONSTRAINT "InventoryMaintenanceLog_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMaintenanceLog" ADD CONSTRAINT "InventoryMaintenanceLog_schoolId_itemId_fkey" FOREIGN KEY ("schoolId", "itemId") REFERENCES "InventoryItem"("schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMaintenanceLog" ADD CONSTRAINT "InventoryMaintenanceLog_schoolId_recordedByMembershipId_fkey" FOREIGN KEY ("schoolId", "recordedByMembershipId") REFERENCES "SchoolMembership"("schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
