import { DEFAULT_TIMEZONE, isValidTimezone, parseDateInTimezone } from "@/lib/timezone";

export type DateRangePreset = "today" | "yesterday" | "7d" | "30d" | "all";
export type ResolvedDateRangePreset = DateRangePreset | "custom";

export type ResolvedDateRange = {
  preset: ResolvedDateRangePreset;
  from: Date | undefined;
  to: Date | undefined;
  fromInput: string;
  toInput: string;
  timezone: string;
};

export const DEFAULT_DATE_PRESET: DateRangePreset = "today";

const VALID_PRESETS = new Set<DateRangePreset>(["today", "yesterday", "7d", "30d", "all"]);
const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function formatDateYmdInTimezone(date: Date, timezone: string): string {
  const safeZone = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: safeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return `${String(shifted.getUTCFullYear()).padStart(4, "0")}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

export function presetToYmdBounds(preset: Exclude<DateRangePreset, "all">, timezone: string, now = new Date()): { fromInput: string; toInput: string } {
  const today = formatDateYmdInTimezone(now, timezone);
  if (preset === "today") return { fromInput: today, toInput: today };
  if (preset === "yesterday") {
    const yesterday = shiftYmd(today, -1);
    return { fromInput: yesterday, toInput: yesterday };
  }
  if (preset === "7d") return { fromInput: shiftYmd(today, -6), toInput: today };
  return { fromInput: shiftYmd(today, -29), toInput: today };
}

export function resolveDateRange(
  params: { range?: string | null; from?: string | null; to?: string | null },
  timezone: string,
  options: { defaultPreset?: DateRangePreset; now?: Date } = {},
): ResolvedDateRange {
  const safeZone = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  const now = options.now ?? new Date();
  const rawRange = params.range?.trim().toLowerCase() ?? "";
  const rawFrom = params.from?.trim() ?? "";
  const rawTo = params.to?.trim() ?? "";

  if (rawRange === "all") {
    return { preset: "all", from: undefined, to: undefined, fromInput: "", toInput: "", timezone: safeZone };
  }

  if (VALID_PRESETS.has(rawRange as DateRangePreset) && rawRange !== "all") {
    const preset = rawRange as Exclude<DateRangePreset, "all">;
    const { fromInput, toInput } = presetToYmdBounds(preset, safeZone, now);
    return {
      preset,
      from: parseDateInTimezone(fromInput, safeZone, false),
      to: parseDateInTimezone(toInput, safeZone, true),
      fromInput,
      toInput,
      timezone: safeZone,
    };
  }

  const hasValidFrom = YMD_PATTERN.test(rawFrom);
  const hasValidTo = YMD_PATTERN.test(rawTo);
  if (hasValidFrom || hasValidTo) {
    const fromInput = hasValidFrom ? rawFrom : "";
    const toInput = hasValidTo ? rawTo : "";
    return {
      preset: "custom",
      from: hasValidFrom ? parseDateInTimezone(fromInput, safeZone, false) : undefined,
      to: hasValidTo ? parseDateInTimezone(toInput, safeZone, true) : undefined,
      fromInput,
      toInput,
      timezone: safeZone,
    };
  }

  const fallback = options.defaultPreset ?? DEFAULT_DATE_PRESET;
  if (fallback === "all") {
    return { preset: "all", from: undefined, to: undefined, fromInput: "", toInput: "", timezone: safeZone };
  }
  const { fromInput, toInput } = presetToYmdBounds(fallback, safeZone, now);
  return {
    preset: fallback,
    from: parseDateInTimezone(fromInput, safeZone, false),
    to: parseDateInTimezone(toInput, safeZone, true),
    fromInput,
    toInput,
    timezone: safeZone,
  };
}
