// Image Prompt Studio's pure parts: the ratios and field names it knows, how a
// model's `Subject: …` lines become label/value rows, and how a saved entry's
// time reads. No DOM and no desk state; the window passes everything in.

export const IPS_ASPECTS = ["16:9", "4:3", "1:1", "3:4", "9:16"];
// The six lines the runtime asks the model for, in the order it asks.
export const IPS_UNIVERSAL_FIELDS = ["Subject", "Style", "Lighting", "Composition", "Negative", "Aspect ratio"];

export interface IpsUniversalRow {
  term: string;
  text: string;
  loose: boolean;
}

// `Subject: …` lines become a two-column list; anything the model wrote
// outside those six lines is kept as a plain row rather than dropped, since
// the copy button hands over the raw text either way.
export function ipsUniversalRows(value: unknown): IpsUniversalRow[] {
  return String(value || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = line.match(/^([A-Za-z ]+):\s*(.*)$/);
      const known =
        match &&
        IPS_UNIVERSAL_FIELDS.some((field) => field.toLowerCase() === (match[1] as string).trim().toLowerCase());
      if (known) return { term: (match[1] as string).trim(), text: match[2] as string, loose: false };
      return { term: "", text: line, loose: true };
    });
}

export function ipsHistoryTime(at: number, locale: string): string {
  const date = new Date(Number(at) || 0);
  if (!Number.isFinite(date.getTime()) || !at) return "";
  const today = new Date().toDateString() === date.toDateString();
  try {
    return new Intl.DateTimeFormat(
      locale,
      today ? { hour: "2-digit", minute: "2-digit" } : { month: "short", day: "numeric" },
    ).format(date);
  } catch {
    return "";
  }
}
