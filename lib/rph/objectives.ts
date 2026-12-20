export type ObjectiveElementKey =
  | "NILAI_AGAMA_DAN_BUDI_PEKERTI"
  | "JATI_DIRI"
  | "DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI";

export type ObjectiveOption = {
  id: string;
  code: string;
  title: string;
  element?: ObjectiveElementKey;
  description?: string;
};

export const OBJECTIVE_ELEMENT_ORDER: ObjectiveElementKey[] = [
  "NILAI_AGAMA_DAN_BUDI_PEKERTI",
  "JATI_DIRI",
  "DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI",
];

export const OBJECTIVE_ELEMENT_META: Record<
  ObjectiveElementKey,
  {
    prefix: string;
    shortLabel: string;
    label: string;
    badgeClass: string;
  }
> = {
  NILAI_AGAMA_DAN_BUDI_PEKERTI: {
    prefix: "NABP",
    shortLabel: "NABP",
    label: "Nilai Agama dan Budi Pekerti",
    badgeClass: "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200",
  },
  JATI_DIRI: {
    prefix: "JD",
    shortLabel: "Jati Diri",
    label: "Jati Diri",
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  },
  DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI: {
    prefix: "DLMSTReSA",
    shortLabel: "Literasi & STEAM",
    label: "Dasar Literasi, Matematika, Sains, Teknologi, Rekayasa, dan Seni",
    badgeClass: "bg-teal-50 text-[#0F5C58] ring-1 ring-teal-200",
  },
};

export const CURATED_OBJECTIVE_PRESETS: Record<
  ObjectiveElementKey,
  Array<{ title: string; description: string }>
> = {
  NILAI_AGAMA_DAN_BUDI_PEKERTI: [
    {
      title: "Berdoa sebelum dan sesudah melakukan kegiatan",
      description: "Anak terbiasa melafalkan doa harian dengan sikap tertib dan penuh rasa syukur.",
    },
    {
      title: "Menjaga kebersihan diri dan lingkungan sekitar",
      description: "Anak mencuci tangan, membuang sampah pada tempatnya, dan merawat benda sekitar.",
    },
    {
      title: "Menunjukkan sikap santun, jujur, dan peduli sesama",
      description: "Anak mengucapkan terima kasih, meminta maaf, dan bersedia menolong teman.",
    },
  ],
  JATI_DIRI: [
    {
      title: "Mengenali dan mengungkapkan emosi secara wajar",
      description: "Anak mampu menyebutkan perasaan senang, sedih, atau kesal dengan kata-kata positif.",
    },
    {
      title: "Menunjukkan kemandirian saat bermain dan merapikan alat",
      description: "Anak menyelesaikan tugas sederhana sendiri dan mengembalikan alat main ke tempatnya.",
    },
    {
      title: "Mengkoordinasikan gerak motorik kasar dan halus",
      description: "Anak aktif bergerak seimbang, memegang alat tulis/gunting, dan menjaga keselamatan diri.",
    },
  ],
  DASAR_LITERASI_MATEMATIKA_SAINS_TEKNOLOGI_REKAYASA_DAN_SENI: [
    {
      title: "Menyimak dan menceritakan kembali isi cerita sederhana",
      description: "Anak merespons pertanyaan guru serta menyampaikan ide menggunakan kalimat sederhana.",
    },
    {
      title: "Mengenal konsep bilangan, pola, dan pengelompokan benda",
      description: "Anak membilang benda konkret, membandingkan ukuran, atau menyusun pola warna/bentuk.",
    },
    {
      title: "Mengeksplorasi sebab-akibat melalui eksperimen sederhana",
      description: "Anak mengamati perubahan benda dan berani mencoba solusi saat membangun karya.",
    },
    {
      title: "Mengekspresikan kreativitas melalui karya seni dan lagu",
      description: "Anak berkreasi menggambar, membentuk, atau bernyanyi sesuai tema pembelajaran.",
    },
  ],
};

export function suggestNextObjectiveCode(
  element: ObjectiveElementKey,
  existingObjectives: Array<Pick<ObjectiveOption, "code">>,
): string {
  const prefix = OBJECTIVE_ELEMENT_META[element].prefix;
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escapedPrefix}-(\\d+)$`, "i");
  let maxNumber = 0;

  for (const objective of existingObjectives) {
    const match = pattern.exec(objective.code.trim());
    if (match) {
      const value = Number.parseInt(match[1], 10);
      if (value > maxNumber) maxNumber = value;
    }
  }

  return `${prefix}-${maxNumber + 1}`;
}
