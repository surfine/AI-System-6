// The Reader window's own state: how wide the source rail is, per axis, as a
// writer remembers it. Everything else the window shows is the open page
// (currentReaderPage, app.js), the project's document tabs, or the selection --
// desk state other modules read and write, so it stays classic and this window
// reads it by bare name.

// Per-axis rail width, remembered per writer (the localStorage key the classic
// window used).
export const READER_SPLIT_STORAGE_KEY = "aiSystem6.readerSplitSizes";

export interface ReaderSplitSizes {
  horizontal?: number;
  vertical?: number;
}

export function storedReaderSplitSizes(): ReaderSplitSizes {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(READER_SPLIT_STORAGE_KEY) || "{}");
    return parsed && typeof parsed === "object" ? (parsed as ReaderSplitSizes) : {};
  } catch {
    return {};
  }
}

export function rememberReaderSplitSize(axis: "horizontal" | "vertical", size: number): void {
  const sizes = storedReaderSplitSizes();
  sizes[axis] = size;
  try {
    localStorage.setItem(READER_SPLIT_STORAGE_KEY, JSON.stringify(sizes));
  } catch {}
}
