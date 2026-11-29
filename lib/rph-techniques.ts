export const assessmentTechniques = [
  "Observasi", "Catatan anekdot", "Hasil karya", "Unjuk kerja",
] as const;

// Accept the previous seed's conjunction/punctuation and common casing, but
// expose only canonical choices to checklists and persistence.
export function parseAssessmentTechniques(value: string) {
  const tokens = value.toLowerCase().replace(/\./g, "").split(/[,;\n]|\s+dan\s+/)
    .map((token) => token.trim().replace(/\s+/g, " ")).filter(Boolean);
  return {
    selected: assessmentTechniques.filter((technique) => tokens.includes(technique.toLowerCase())),
    unknown: tokens.filter((token) => !assessmentTechniques.some((technique) => technique.toLowerCase() === token)),
  };
}

export function normalizeAssessmentTechniques(value: string): string {
  return parseAssessmentTechniques(value).selected.join(", ");
}
