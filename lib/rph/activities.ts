import { z } from "zod";

export type RphActivityItem = {
  time: string;
  activity: string;
  imageFileId?: string;
};

export const MAX_ACTIVITY_ROWS = 50;

export const ACTIVITY_TIME_OPTIONS: readonly string[] = Array.from(
  { length: 49 },
  (_, index) => {
    const totalMinutes = 6 * 60 + index * 15;
    const hour = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const minute = String(totalMinutes % 60).padStart(2, "0");
    return `${hour}:${minute}`;
  },
);

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const LINE_TIME_PREFIX = /^([01]\d|2[0-3]):[0-5]\d\s*(?:—|-|\|)\s*(.*)$/;

export const activityItemSchema = z
  .object({
    time: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || TIME_PATTERN.test(value),
        "Format jam kegiatan harus JJ:MM.",
      ),
    activity: z.string().trim().max(1_000),
    imageFileId: z
      .string()
      .trim()
      .max(128)
      .optional()
      .transform((value) => (value ? value : undefined)),
  })
  .superRefine((item, ctx) => {
    if (item.time !== "" && item.activity === "" && !item.imageFileId) {
      ctx.addIssue({
        code: "custom",
        path: ["activity"],
        message: "Isi uraian kegiatan untuk baris yang memiliki jam.",
      });
    }
  })
  .transform((item) => {
    const normalized: RphActivityItem = {
      time: item.time,
      activity: item.activity,
    };
    if (item.imageFileId) {
      normalized.imageFileId = item.imageFileId;
    }
    return normalized;
  });

export const activityListSchema = z
  .array(activityItemSchema)
  .max(MAX_ACTIVITY_ROWS, `Maksimal ${MAX_ACTIVITY_ROWS} baris kegiatan per bagian.`)
  .transform((items) =>
    items.filter(
      (item) => item.time !== "" || item.activity !== "" || Boolean(item.imageFileId),
    ),
  );

export function collectActivityImageFileIds(
  items: readonly RphActivityItem[],
): string[] {
  return Array.from(
    new Set(
      items
        .map((item) => item.imageFileId?.trim() ?? "")
        .filter(Boolean),
    ),
  );
}

export function parseActivityTextToItems(text: string): RphActivityItem[] {
  if (!text.trim()) return [];
  const items: RphActivityItem[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const matched = LINE_TIME_PREFIX.exec(line);
    if (matched) {
      const activity = matched[2].trim();
      const time = line.slice(0, 5);
      if (activity) {
        items.push({ time, activity });
      } else {
        items.push({ time: "", activity: line });
      }
      continue;
    }
    items.push({ time: "", activity: line });
  }
  return items.slice(0, MAX_ACTIVITY_ROWS);
}

export function formatActivityItemsToText(items: readonly RphActivityItem[]): string {
  return items
    .map((item) => ({
      time: item.time.trim(),
      activity: item.activity.trim(),
    }))
    .filter((item) => item.activity !== "")
    .map((item) => (item.time ? `${item.time} — ${item.activity}` : item.activity))
    .join("\n");
}

export function resolveActivityItems(
  storedItems: unknown,
  fallbackText?: string | null,
): RphActivityItem[] {
  if (Array.isArray(storedItems) && storedItems.length > 0) {
    const parsed = activityListSchema.safeParse(storedItems);
    if (parsed.success && parsed.data.length > 0) {
      return parsed.data;
    }
  }
  return parseActivityTextToItems(fallbackText ?? "");
}

export function normalizeActivityInput(input: {
  items?: unknown;
  text?: string | null;
}): { items: RphActivityItem[]; text: string } {
  if (input.items !== undefined && input.items !== null) {
    const items = activityListSchema.parse(input.items);
    if (items.length > 0 || !input.text?.trim()) {
      return { items, text: formatActivityItemsToText(items) };
    }
  }
  const items = parseActivityTextToItems(input.text ?? "");
  return { items, text: formatActivityItemsToText(items) };
}

export function normalizeActivitySections(input: {
  openingItems?: unknown;
  opening?: string | null;
  mainActivityItems?: unknown;
  mainActivities?: string | null;
  closingItems?: unknown;
  closing?: string | null;
}) {
  const opening = normalizeActivityInput({
    items: input.openingItems,
    text: input.opening,
  });
  const main = normalizeActivityInput({
    items: input.mainActivityItems,
    text: input.mainActivities,
  });
  const closing = normalizeActivityInput({
    items: input.closingItems,
    text: input.closing,
  });

  return {
    opening: opening.text,
    openingItems: opening.items,
    mainActivities: main.text,
    mainActivityItems: main.items,
    closing: closing.text,
    closingItems: closing.items,
  };
}

export function withResolvedActivityItems<
  T extends {
    opening: string;
    openingItems: unknown;
    mainActivities: string;
    mainActivityItems: unknown;
    closing: string;
    closingItems: unknown;
  },
>(
  record: T,
): Omit<T, "openingItems" | "mainActivityItems" | "closingItems"> & {
  openingItems: RphActivityItem[];
  mainActivityItems: RphActivityItem[];
  closingItems: RphActivityItem[];
} {
  return {
    ...record,
    openingItems: resolveActivityItems(record.openingItems, record.opening),
    mainActivityItems: resolveActivityItems(
      record.mainActivityItems,
      record.mainActivities,
    ),
    closingItems: resolveActivityItems(record.closingItems, record.closing),
  };
}
