export type Theme = "light" | "dark";

const KEY = "hfhf-theme";

export function initialTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function persistTheme(t: Theme): void {
  localStorage.setItem(KEY, t);
  document.documentElement.dataset.theme = t;
}

export function mapStyleUrl(t: Theme): string {
  return t === "dark"
    ? "https://tiles.openfreemap.org/styles/dark"
    : "https://tiles.openfreemap.org/styles/positron";
}

/**
 * Time band colours, strongest first (index = rank from bandRanks), and how
 * opaque the bands are drawn. One sequential scale from navy through teal and
 * green to pale yellow: neighbouring steps differ in both hue and lightness,
 * so the bands are easy to tell apart, and it stays clear of the pure blue,
 * red and pink of the metro and train lines drawn on top. On the dark map the
 * order flips, so the closest band is always the most prominent.
 */
export const BAND_COLOURS: Record<Theme, string[]> = {
  light: ["#1B3A6B", "#1F8A8A", "#7DCB8F", "#E3EB8F"],
  dark: ["#F4E87C", "#8FD694", "#2FA4A4", "#3A5F9E"],
};
export const BAND_OPACITY: Record<Theme, number> = { light: 0.55, dark: 0.62 };

/**
 * When comparing two places: the wash over ground only one of them reaches
 * within the time limit. Neutral, so it reads as "not this" next to the bands.
 */
export const ONLY_WASH: Record<Theme, string> = {
  light: "rgba(15, 42, 42, 0.16)",
  dark: "rgba(228, 239, 237, 0.13)",
};

/** "#0B6E6E" + 0.4 -> "rgba(11, 110, 110, 0.4)", for legend swatches. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha.toFixed(3)})`;
}
