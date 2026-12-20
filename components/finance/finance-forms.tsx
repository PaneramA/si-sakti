"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import type { CashDirection, PaymentMethod } from "@prisma/client";

import {
  createStudentBill,
  generateClassBills,
  recordCashTransaction,
  recordPayment,
  voidCashTransaction,
  voidPayment,
  voidStudentBill,
} from "../../app/(protected)/finance/actions";
import { FileUploadControl, type UploadedFileMeta } from "../files/file-upload-control";
import { FormFeedback, type FeedbackState as Feedback } from "../ui/form-feedback";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";

export function CreateStudentBillForm({
  students,
  defaultMonth,
  defaultYear,
  onDone,
}: {
  students: Array<{ id: string; studentNumber: string; name: string }>;
  defaultMonth: number;
  defaultYear: number;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        await createStudentBill({
          studentId: String(data.get("studentId") ?? ""),
          title: String(data.get("title") ?? ""),
          periodMonth: Number(data.get("periodMonth")),
          periodYear: Number(data.get("periodYear")),
          amount: Number(data.get("amount")),
          dueDate: String(data.get("dueDate") ?? "") || null,
        });
        form.reset();
        const message = "Tagihan murid berhasil dibuat.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Tagihan gagal dibuat.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label="Buat tagihan murid" className="space-y-3" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-3" disabled={pending || students.length === 0}>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-student`}>
          Murid
          <select className={fieldClass} id={`${id}-student`} name="studentId" required>
            {students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name} ({student.studentNumber})
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-title`}>
          Judul tagihan
          <input
            className={fieldClass}
            defaultValue="SPP Bulanan"
            id={`${id}-title`}
            maxLength={120}
            name="title"
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-month`}>
            Bulan
            <input
              className={fieldClass}
              defaultValue={defaultMonth}
              id={`${id}-month`}
              max={12}
              min={1}
              name="periodMonth"
              required
              type="number"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-year`}>
            Tahun
            <input
              className={fieldClass}
              defaultValue={defaultYear}
              id={`${id}-year`}
              max={2100}
              min={2000}
              name="periodYear"
              required
              type="number"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-amount`}>
            Nominal (Rp)
            <input
              className={fieldClass}
              defaultValue={250000}
              id={`${id}-amount`}
              min={1}
              name="amount"
              required
              type="number"
            />
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-due`}>
          Jatuh tempo (opsional)
          <input className={fieldClass} id={`${id}-due`} name="dueDate" type="date" />
        </label>
        <button className={buttonClass} disabled={pending || students.length === 0} type="submit">
          {pending ? "Menyimpan…" : "Buat tagihan"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function GenerateClassBillsForm({
  classes,
  defaultMonth,
  defaultYear,
  onDone,
}: {
  classes: Array<{ id: string; name: string; academicYearName: string; activeStudentCount: number }>;
  defaultMonth: number;
  defaultYear: number;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        const result = await generateClassBills({
          classId: String(data.get("classId") ?? ""),
          title: String(data.get("title") ?? ""),
          periodMonth: Number(data.get("periodMonth")),
          periodYear: Number(data.get("periodYear")),
          amount: Number(data.get("amount")),
          dueDate: String(data.get("dueDate") ?? "") || null,
        });
        const message =
          result.createdCount > 0
            ? `${result.createdCount} tagihan kelas berhasil dibuat.`
            : "Semua murid aktif di kelas ini sudah memiliki tagihan periode tersebut.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Tagihan massal gagal dibuat.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label="Buat tagihan satu kelas" className="space-y-3" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-3" disabled={pending || classes.length === 0}>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-class`}>
          Kelas
          <select className={fieldClass} id={`${id}-class`} name="classId" required>
            {classes.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.academicYearName}) · {item.activeStudentCount} murid
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-title`}>
          Judul tagihan
          <input
            className={fieldClass}
            defaultValue="SPP Bulanan"
            id={`${id}-title`}
            maxLength={120}
            name="title"
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-month`}>
            Bulan
            <input
              className={fieldClass}
              defaultValue={defaultMonth}
              id={`${id}-month`}
              max={12}
              min={1}
              name="periodMonth"
              required
              type="number"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-year`}>
            Tahun
            <input
              className={fieldClass}
              defaultValue={defaultYear}
              id={`${id}-year`}
              max={2100}
              min={2000}
              name="periodYear"
              required
              type="number"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-amount`}>
            Nominal (Rp)
            <input
              className={fieldClass}
              defaultValue={250000}
              id={`${id}-amount`}
              min={1}
              name="amount"
              required
              type="number"
            />
          </label>
        </div>
        <button className={buttonClass} disabled={pending || classes.length === 0} type="submit">
          {pending ? "Memproses…" : "Terbitkan tagihan kelas"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function RecordPaymentForm({
  billId,
  remainingAmount,
  today,
  onDone,
}: {
  billId: string;
  remainingAmount: number;
  today: string;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        const res = await recordPayment({
          billId,
          amount: Number(data.get("amount")),
          paidAt: String(data.get("paidAt") ?? today),
          method: String(data.get("method") ?? "CASH") as PaymentMethod,
          note: String(data.get("note") ?? ""),
          idempotencyKey,
        });
        setIdempotencyKey(crypto.randomUUID());
        const message = `Pembayaran berhasil dicatat (${res.receiptNumber}).`;
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Pembayaran gagal dicatat.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label={`Catat pembayaran ${billId}`} className="space-y-4" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-3" disabled={pending}>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-medium text-slate-800" htmlFor={`${id}-amount`}>
            Nominal bayar (Rp)
            <input
              className={fieldClass}
              defaultValue={remainingAmount}
              id={`${id}-amount`}
              max={remainingAmount}
              min={1}
              name="amount"
              required
              type="number"
            />
          </label>
          <label className="block text-xs font-medium text-slate-800" htmlFor={`${id}-date`}>
            Tanggal bayar
            <input
              className={fieldClass}
              defaultValue={today}
              id={`${id}-date`}
              name="paidAt"
              required
              type="date"
            />
          </label>
          <label className="block text-xs font-medium text-slate-800" htmlFor={`${id}-method`}>
            Metode
            <select className={fieldClass} defaultValue="CASH" id={`${id}-method`} name="method">
              <option value="CASH">Tunai</option>
              <option value="TRANSFER">Transfer</option>
            </select>
          </label>
        </div>
        <label className="block text-xs font-medium text-slate-800" htmlFor={`${id}-note`}>
          Keterangan (opsional)
          <input
            className={fieldClass}
            id={`${id}-note`}
            maxLength={240}
            name="note"
            placeholder="Mis. diterima oleh bendahara"
          />
        </label>
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : "Simpan pembayaran & buat kuitansi"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function CashTransactionForm({
  today,
  onDone,
}: {
  today: string;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [uploadedFile, setUploadedFile] = useState<UploadedFileMeta | null>(null);
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        await recordCashTransaction({
          direction: String(data.get("direction") ?? "IN") as CashDirection,
          category: String(data.get("category") ?? ""),
          amount: Number(data.get("amount")),
          occurredAt: String(data.get("occurredAt") ?? today),
          description: String(data.get("description") ?? ""),
          idempotencyKey,
          attachmentFileId: uploadedFile?.id ?? null,
        });
        form.reset();
        setUploadedFile(null);
        setIdempotencyKey(crypto.randomUUID());
        const message = "Catatan kas berhasil disimpan.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Catatan kas gagal disimpan.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label="Catat transaksi kas" className="space-y-3" onSubmit={submit}>
      <fieldset className="min-w-0 space-y-3" disabled={pending}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-dir`}>
            Jenis kas
            <select className={fieldClass} defaultValue="OUT" id={`${id}-dir`} name="direction">
              <option value="IN">Kas masuk</option>
              <option value="OUT">Kas keluar</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-cat`}>
            Kategori
            <input
              className={fieldClass}
              id={`${id}-cat`}
              maxLength={80}
              name="category"
              placeholder="Contoh: Operasional, Perlengkapan, Donasi"
              required
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-amt`}>
            Nominal (Rp)
            <input
              className={fieldClass}
              id={`${id}-amt`}
              min={1}
              name="amount"
              required
              type="number"
            />
          </label>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-date`}>
            Tanggal transaksi
            <input
              className={fieldClass}
              defaultValue={today}
              id={`${id}-date`}
              name="occurredAt"
              required
              type="date"
            />
          </label>
        </div>
        <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-desc`}>
          Keterangan
          <input
            className={fieldClass}
            id={`${id}-desc`}
            maxLength={240}
            name="description"
            required
          />
        </label>
        <FileUploadControl
          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
          disabled={pending}
          helperText="Opsional: bukti struk/nota (PDF atau gambar, maks. 10 MB)."
          label="Bukti transaksi (opsional)"
          onUploaded={(file) => setUploadedFile(file)}
          scope="FINANCE_RECEIPT_PROOF"
        />
        {uploadedFile && (
          <p className="text-xs text-slate-600">
            Terlampir: <span className="font-semibold">{uploadedFile.originalName}</span>
          </p>
        )}
        <button className={buttonClass} disabled={pending} type="submit">
          {pending ? "Menyimpan…" : "Simpan catatan kas"}
        </button>
      </fieldset>
      <FormFeedback feedback={feedback} />
    </form>
  );
}

export function VoidTransactionForm({
  kind,
  targetId,
  label,
  onDone,
}: {
  kind: "payment" | "bill" | "cash";
  targetId: string;
  label: string;
  onDone?: (message: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback>({ message: "", failed: false });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback({ message: "", failed: false });
    startTransition(async () => {
      try {
        if (kind === "payment") await voidPayment({ id: targetId, reason });
        else if (kind === "bill") await voidStudentBill({ id: targetId, reason });
        else await voidCashTransaction({ id: targetId, reason });
        setReason("");
        const message = "Koreksi/void berhasil dicatat.";
        setFeedback({ message, failed: false });
        onDone?.(message);
      } catch (error) {
        setFeedback({
          message:
            error instanceof Error && error.message
              ? error.message
              : "Gagal membatalkan transaksi.",
          failed: true,
        });
      }
    });
  }

  return (
    <form aria-label={label} className="space-y-4" onSubmit={submit}>
      <label className="block text-sm font-medium text-slate-800">
        Alasan koreksi / void
        <input
          aria-label="Alasan void"
          className={fieldClass}
          disabled={pending}
          maxLength={240}
          minLength={3}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Tuliskan alasan pembatalan (min. 3 karakter)"
          required
          value={reason}
        />
      </label>
      <button
        className="min-h-11 cursor-pointer rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-rose-700 disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? "Memproses…" : "Void"}
      </button>
      <FormFeedback feedback={feedback} />
    </form>
  );
}
