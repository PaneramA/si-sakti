"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import { saveSchoolIdentityAction } from "../../app/(protected)/school/settings/actions";
import type { SchoolLetterheadDTO } from "../../lib/rph/rph";
import { FileUploadControl } from "../files/file-upload-control";
import { FormFeedback, type FeedbackState } from "../ui/form-feedback";
import { SchoolBrandIcon } from "../ui/icons";
import { fieldClass, primaryButtonClass as buttonClass } from "../ui/styles";

export function SchoolLetterheadPreview({
  letterhead,
}: {
  letterhead: SchoolLetterheadDTO;
}) {
  const contactParts = [
    letterhead.phone ? `Telp. ${letterhead.phone}` : "",
    letterhead.email ? `Email: ${letterhead.email}` : "",
    letterhead.npsn ? `NPSN: ${letterhead.npsn}` : "",
  ].filter(Boolean);

  return (
    <div className="rph-letterhead pb-3">
      <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:items-center sm:gap-5 sm:text-left">
        {letterhead.logoFile && (
          // Authenticated /api/files endpoint + @media print compatibility require native <img>.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            alt={`Logo ${letterhead.schoolName}`}
            className="h-16 w-16 shrink-0 object-contain sm:h-20 sm:w-20"
            src={`/api/files/${encodeURIComponent(letterhead.logoFile.id)}`}
          />
        )}
        <div
          className={`min-w-0 flex-1 ${letterhead.logoFile ? "sm:text-center" : "text-center"}`}
        >
          {letterhead.letterheadSubtitle && (
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-stone-700">
              {letterhead.letterheadSubtitle}
            </p>
          )}
          <p className="text-lg font-extrabold uppercase tracking-wide text-slate-950 sm:text-xl">
            {letterhead.schoolName}
          </p>
          {letterhead.address ? (
            <p className="mt-0.5 text-xs leading-relaxed text-stone-700">
              {letterhead.address}
            </p>
          ) : (
            <p className="mt-0.5 text-xs italic text-stone-400" data-print-hidden>
              Alamat sekolah belum dilengkapi pada kop surat.
            </p>
          )}
          {contactParts.length > 0 && (
            <p className="mt-0.5 text-xs font-medium text-stone-700">
              {contactParts.join(" · ")}
            </p>
          )}
        </div>
        {letterhead.logoFile && (
          <div aria-hidden="true" className="hidden w-16 shrink-0 sm:block sm:w-20" />
        )}
      </div>
      <div aria-hidden="true" className="mt-3 border-b-[3px] border-slate-900" />
      <div aria-hidden="true" className="mt-0.5 border-b border-slate-900" />
    </div>
  );
}

export function SchoolIdentityForm({
  letterhead,
  onDone,
}: {
  letterhead: SchoolLetterheadDTO;
  onDone?: (message: string) => void;
}) {
  const id = useId();
  const [pending, startTransition] = useTransition();
  const [schoolName, setSchoolName] = useState(letterhead.schoolName);
  const [letterheadSubtitle, setLetterheadSubtitle] = useState(
    letterhead.letterheadSubtitle,
  );
  const [npsn, setNpsn] = useState(letterhead.npsn);
  const [address, setAddress] = useState(letterhead.address);
  const [phone, setPhone] = useState(letterhead.phone);
  const [email, setEmail] = useState(letterhead.email);
  const [principalName, setPrincipalName] = useState(letterhead.principalName);
  const [logoFile, setLogoFile] = useState(letterhead.logoFile);
  const [feedback, setFeedback] = useState<FeedbackState>({
    message: "",
    failed: false,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback({ message: "", failed: false });

    startTransition(async () => {
      try {
        const result = await saveSchoolIdentityAction({
          schoolName,
          letterheadSubtitle,
          address,
          phone,
          email,
          npsn,
          principalName,
          logoFileId: logoFile?.id ?? null,
        });
        if (!result.ok) {
          setFeedback({ message: result.message, failed: true });
          return;
        }
        setFeedback({ message: result.message, failed: false });
        onDone?.(result.message);
      } catch {
        setFeedback({
          message: "Profil sekolah gagal disimpan. Periksa isian dan coba lagi.",
          failed: true,
        });
      }
    });
  }

  const previewName = schoolName.trim() || letterhead.schoolName;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        <div className="min-w-0 rounded-2xl border border-teal-900/20 bg-gradient-to-b from-[#0F4C49] via-[#0B3937] to-[#082928] p-4 text-white shadow-xs">
          <p className="text-[10px] font-bold uppercase tracking-widest text-teal-200/80">
            Pratinjau Sidebar
          </p>
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-white/5 p-2">
            {logoFile ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt={`Pratinjau logo sidebar ${previewName}`}
                className="size-10 shrink-0 rounded-xl bg-white object-contain p-1 shadow-sm"
                src={`/api/files/${encodeURIComponent(logoFile.id)}`}
              />
            ) : (
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-400 text-slate-950 shadow-sm">
                <SchoolBrandIcon className="size-5" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-amber-300">
                SI-SAKTI
              </p>
              <p className="truncate text-base font-bold text-white">{previewName}</p>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-teal-100/75">
            Logo &amp; nama di atas tampil otomatis di sidebar, header HP, kuitansi SPP, dan dokumen RPH.
          </p>
        </div>

        <div className="min-w-0 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-500">
            Pratinjau Kop Surat Resmi
          </p>
          <SchoolLetterheadPreview
            letterhead={{
              schoolName: previewName,
              letterheadSubtitle,
              address,
              phone,
              email,
              npsn,
              principalName,
              logoFile,
            }}
          />
        </div>
      </div>

      <form
        aria-label="Profil, logo, dan kop surat sekolah"
        className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-5"
        onSubmit={submit}
      >
        <fieldset className="min-w-0 space-y-4" disabled={pending}>
          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-school-name`}>
            Nama sekolah
            <input
              className={fieldClass}
              id={`${id}-school-name`}
              maxLength={160}
              minLength={2}
              name="schoolName"
              onChange={(event) => setSchoolName(event.target.value)}
              placeholder="Contoh: TK Harapan Bangsa"
              required
              value={schoolName}
            />
          </label>

          <div className="rounded-2xl border border-stone-200 bg-[#FAF8F5] p-4">
            <FileUploadControl
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              disabled={pending}
              helperText="Gunakan logo PNG transparan atau JPG/WEBP (maks. 10 MB). Otomatis tampil di sidebar, kop RPH, dan kuitansi."
              label="Logo sekolah"
              onUploaded={(file) =>
                setLogoFile({ id: file.id, originalName: file.originalName })
              }
              scope="SCHOOL_LOGO"
            />
            {logoFile && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white p-3">
                <div className="flex min-w-0 items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    alt={`Pratinjau logo ${previewName}`}
                    className="h-12 w-12 shrink-0 rounded-lg border border-stone-200 bg-white object-contain p-1"
                    src={`/api/files/${encodeURIComponent(logoFile.id)}`}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-800">
                      {logoFile.originalName}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Terpasang di sidebar, header HP, kop RPH, dan kuitansi
                    </p>
                  </div>
                </div>
                <button
                  className="cursor-pointer rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
                  onClick={() => setLogoFile(null)}
                  type="button"
                >
                  Hapus logo
                </button>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-sub`}>
              Nama yayasan / instansi (opsional)
              <input
                className={fieldClass}
                id={`${id}-sub`}
                maxLength={160}
                name="letterheadSubtitle"
                onChange={(event) => setLetterheadSubtitle(event.target.value)}
                placeholder="Contoh: YAYASAN PENDIDIKAN CERIA NUSANTARA"
                value={letterheadSubtitle}
              />
            </label>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-npsn`}>
              NPSN (opsional)
              <input
                className={fieldClass}
                id={`${id}-npsn`}
                maxLength={40}
                name="npsn"
                onChange={(event) => setNpsn(event.target.value)}
                placeholder="Contoh: 20265432"
                value={npsn}
              />
            </label>
          </div>

          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-address`}>
            Alamat lengkap sekolah
            <textarea
              className={fieldClass}
              id={`${id}-address`}
              maxLength={320}
              name="address"
              onChange={(event) => setAddress(event.target.value)}
              placeholder="Contoh: Jl. Melati No. 12, Kec. Sukamaju, Kota Bandung 40123"
              rows={2}
              value={address}
            />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-phone`}>
              Nomor telepon
              <input
                className={fieldClass}
                id={`${id}-phone`}
                maxLength={60}
                name="phone"
                onChange={(event) => setPhone(event.target.value)}
                placeholder="Contoh: (022) 7654321 / 0812-3456-7890"
                value={phone}
              />
            </label>
            <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-email`}>
              Email sekolah (opsional)
              <input
                className={fieldClass}
                id={`${id}-email`}
                maxLength={160}
                name="email"
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Contoh: info@tk-ceria.sch.id"
                type="email"
                value={email}
              />
            </label>
          </div>

          <label className="block text-sm font-medium text-slate-800" htmlFor={`${id}-principal`}>
            Nama kepala sekolah (untuk tanda tangan PDF)
            <input
              className={fieldClass}
              id={`${id}-principal`}
              maxLength={120}
              name="principalName"
              onChange={(event) => setPrincipalName(event.target.value)}
              placeholder="Contoh: Hj. Siti Aminah, S.Pd."
              value={principalName}
            />
          </label>

          <button className={buttonClass} disabled={pending} type="submit">
            {pending ? "Menyimpan…" : "Simpan profil & logo sekolah"}
          </button>
        </fieldset>
        <FormFeedback feedback={feedback} />
      </form>
    </div>
  );
}

export const LetterheadForm = SchoolIdentityForm;
