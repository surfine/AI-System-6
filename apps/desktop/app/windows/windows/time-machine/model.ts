// What the Time Machine window says about a page, an address and an archive:
// pure functions, so the window and a contract read the same words. The page
// itself, the archive request and the sandboxed frame are the navigation
// pipeline in features/time-machine.js; this file only reads that shape.

import { currentLanguage } from "../../../../app.ts";
import { tr } from "../../../core/config.ts";
import { getActiveDocumentTab } from "../../../features/project-disk.ts";
export interface TimeMachineArchive {
  provider?: string;
  capturedAt?: string;
  originalUrl?: string;
  snapshotUrl?: string;
  browseUrl?: string;
  [field: string]: unknown;
}

export interface TimeMachinePage {
  title?: string;
  url?: string;
  fetchedUrl?: string;
  reader?: { title?: string; text?: string; completeness?: string } | null;
  archive?: TimeMachineArchive | null;
  engine?: string;
  retrievedAt?: string;
  [field: string]: unknown;
}

export function timeMachineToday(): string {
  return new Date().toISOString().slice(0, 10);
}

export function timeMachineNormalizeAddress(value: unknown): string {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(candidate);
  if (!["http:", "https:"].includes(parsed.protocol)) throw new Error(tr("time_machine_invalid_url"));
  parsed.hash = "";
  return parsed.href;
}

export function timeMachineUnwrapArchiveUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return value;
  }
  if (parsed.hostname.toLowerCase() !== "web.archive.org") return parsed.href;
  const match = parsed.pathname.match(/^\/web\/\d+(?:[a-z_]+)?\/(https?:\/\/.+)$/i);
  if (match?.[1]) {
    try {
      return new URL(`${match[1]}${parsed.search}`).href;
    } catch {
      return parsed.href;
    }
  }
  const originalUrl =
    currentTimeMachinePage?.url ||
    (getActiveDocumentTab("timeMachine")?.state as { address?: string } | undefined)?.address ||
    "";
  if (originalUrl) {
    try {
      return new URL(`${parsed.pathname}${parsed.search}`, originalUrl).href;
    } catch {
      return parsed.href;
    }
  }
  return parsed.href;
}

export function timeMachineCanonicalProvider(value: unknown): "" | "wayback" | "archive-is" {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  if (raw === "wayback" || raw === "web.archive.org") return "wayback";
  if (raw === "archive-is" || raw === "archive-today") return "archive-is";
  let hostname = raw;
  try {
    hostname = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
  } catch {
    hostname = raw;
  }
  return ["archive.today", "archive.is", "archive.ph", "archive.vn", "archive.fo", "archive.li", "archive.md"].includes(
    hostname,
  )
    ? "archive-is"
    : "";
}

export function timeMachineWaybackCapturedAt(value: string): string {
  let timestamp = "";
  try {
    timestamp = new URL(value).pathname.match(/^\/web\/(\d{14})/i)?.[1] || "";
  } catch {
    timestamp = "";
  }
  if (!timestamp) return "";
  const iso = `${timestamp.slice(0, 4)}-${timestamp.slice(4, 6)}-${timestamp.slice(6, 8)}T${timestamp.slice(8, 10)}:${timestamp.slice(10, 12)}:${timestamp.slice(12, 14)}.000Z`;
  return Number.isNaN(Date.parse(iso)) ? "" : iso;
}

export function timeMachineProviderLabel(provider: unknown): string {
  const canonical = timeMachineCanonicalProvider(provider);
  if (canonical === "wayback") return "Wayback";
  if (canonical === "archive-is") return "archive.today";
  return tr("automatic");
}

export function timeMachineCalendarLocale(): string {
  return currentLanguage === "zh" ? "zh-CN" : "en-US";
}

export function timeMachineCalendarDate(value: unknown): Date | null {
  const match = String(value || "").match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!match?.[1] || !match[2]) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3] || 1)));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function timeMachineCalendarDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function timeMachineCalendarDateLabel(value: unknown): string {
  const date = timeMachineCalendarDate(String(value || "").slice(0, 10));
  if (!date) return "";
  return new Intl.DateTimeFormat(timeMachineCalendarLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function timeMachineCalendarDayData(
  daysByYear: Record<string, Array<{ date: string; count?: number; timestamp?: string }>>,
  year: number,
  date: string,
): { date: string; count?: number; timestamp?: string } | null {
  return (daysByYear[String(year)] || []).find((entry) => entry.date === date) || null;
}

export function timeMachineCapturedDayLabel(value: unknown): string {
  if (!value) return tr("time_machine_unknown_date");
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return tr("time_machine_unknown_date");
  return parsed.toLocaleDateString();
}

export function timeMachineCapturedLabel(value: unknown): string {
  if (!value) return tr("time_machine_unknown_date");
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return tr("time_machine_unknown_date");
  return parsed.toLocaleString();
}
