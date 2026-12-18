import Link from "next/link";

import type { DateRangePreset, ResolvedDateRangePreset } from "@/lib/date-range";

export type DateRangeBarProps = {
  basePath: string;
  activePreset: ResolvedDateRangePreset;
  fromInput: string;
  toInput: string;
  timezone: string;
  preservedParams?: Record<string, string | undefined>;
  compact?: boolean;
};

const PRESETS: readonly { value: DateRangePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "7d", label: "Last 7d" },
  { value: "30d", label: "Last 30d" },
  { value: "all", label: "All time" },
];

function filterPreservedEntries(
  preservedParams?: Record<string, string | undefined>,
): [string, string][] {
  if (!preservedParams) return [];
  const entries: [string, string][] = [];
  for (const [key, value] of Object.entries(preservedParams)) {
    if (
      value === undefined ||
      value === "" ||
      key === "from" ||
      key === "to" ||
      key === "page" ||
      key === "range"
    ) {
      continue;
    }
    entries.push([key, value]);
  }
  return entries;
}

function buildPresetHref(
  basePath: string,
  preset: DateRangePreset,
  preservedEntries: readonly [string, string][],
): string {
  const params = new URLSearchParams();
  for (const [key, value] of preservedEntries) {
    params.set(key, value);
  }
  params.set("range", preset);
  return `${basePath}?${params.toString()}`;
}

export default function DateRangeBar({
  basePath,
  activePreset,
  fromInput,
  toInput,
  timezone,
  preservedParams,
  compact = false,
}: DateRangeBarProps) {
  const preservedEntries = filterPreservedEntries(preservedParams);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-[#121212] bg-[#FFFFFF] px-3 py-2.5 shadow-[4px_4px_0_#121212]">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range presets">
        {PRESETS.map((preset) => {
          const active = activePreset === preset.value;
          return (
            <Link
              key={preset.value}
              href={buildPresetHref(basePath, preset.value, preservedEntries)}
              aria-current={active ? "true" : undefined}
              className={`min-h-9 border-2 border-[#121212] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0] ${
                active
                  ? "bg-[#121212] text-[#FFFFFF]"
                  : "bg-[#FFFFFF] text-[#121212] hover:bg-[#F0C020]"
              }`}
            >
              {preset.label}
            </Link>
          );
        })}
      </div>

      {!compact ? (
        <div className="flex flex-wrap items-center gap-2">
          <form
            key={`${activePreset}:${fromInput}:${toInput}`}
            method="get"
            action={basePath}
            className="flex flex-wrap items-center gap-2"
          >
            {preservedEntries.map(([key, value]) => (
              <input key={key} type="hidden" name={key} value={value} />
            ))}
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#404040]">
              <span>From</span>
              <input
                type="date"
                name="from"
                defaultValue={fromInput}
                className="min-h-9 border-2 border-[#121212] bg-[#FFFFFF] px-2 py-1 text-xs font-semibold text-[#121212] outline-none focus:border-[#1040C0]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#404040]">
              <span>To</span>
              <input
                type="date"
                name="to"
                defaultValue={toInput}
                className="min-h-9 border-2 border-[#121212] bg-[#FFFFFF] px-2 py-1 text-xs font-semibold text-[#121212] outline-none focus:border-[#1040C0]"
              />
            </label>
            <button
              type="submit"
              className="min-h-9 border-2 border-[#121212] bg-[#1040C0] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] text-[#FFFFFF] shadow-[2px_2px_0_#121212] transition hover:bg-[#D02020] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
            >
              Apply
            </button>
          </form>
          <span
            className="border-2 border-[#121212] bg-[#F0F0F0] px-2.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-[#404040]"
            title="Account reporting timezone"
          >
            {timezone}
          </span>
        </div>
      ) : null}
    </div>
  );
}
