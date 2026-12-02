import type { ReactNode } from "react";
import {
  DEFAULT_STROKE,
  ICON_BOX,
  LEGEND_ICON_PX,
  MODE_ICON_PATHS,
  PLACE_ICON_PATHS,
  strokeFor,
  type IconName,
  type PlaceIconName,
} from "../lib/icons";

/**
 * The same pictograms the map draws, from one shared set of paths so the chips
 * and the map cannot drift apart. Transit modes take the text colour, since on
 * the map their colour belongs to the line rather than the mode; places keep
 * their category colour, because that is how they appear on the map.
 */
function Pictogram({ paths, colour, stroke }: { paths: string[]; colour?: string; stroke?: number }) {
  return (
    <svg
      width={LEGEND_ICON_PX}
      height={LEGEND_ICON_PX}
      viewBox={`0 0 ${ICON_BOX} ${ICON_BOX}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke ?? DEFAULT_STROKE}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={colour ? { color: colour } : undefined}
      aria-hidden="true"
    >
      {paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

export const ModeIcon = ({ name }: { name: IconName }) => (
  <Pictogram paths={MODE_ICON_PATHS[name]} stroke={strokeFor(name)} />
);

export const PlaceIcon = ({ name, colour }: { name: PlaceIconName; colour: string }) => (
  <Pictogram paths={PLACE_ICON_PATHS[name]} colour={colour} stroke={strokeFor(name)} />
);

/** Small line icons for buttons, drawn on a 24-unit grid. */
const GLYPHS = {
  search: ["M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15z", "M16 16l5 5"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  locate: [
    "M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14z",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M12 2v3",
    "M12 19v3",
    "M2 12h3",
    "M19 12h3",
  ],
  sun: [
    "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
    "M12 2v2",
    "M12 20v2",
    "M4.9 4.9l1.4 1.4",
    "M17.7 17.7l1.4 1.4",
    "M2 12h2",
    "M20 12h2",
    "M4.9 19.1l1.4-1.4",
    "M17.7 6.3l1.4-1.4",
  ],
  moon: ["M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"],
  info: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z", "M12 11v5", "M12 7.5v.5"],
  pin: ["M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11z", "M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  alert: ["M12 3l9.5 17h-19z", "M12 10v4", "M12 17v.5"],
  offline: ["M2 8.5a15 15 0 0 1 20 0", "M5.5 12a10 10 0 0 1 13 0", "M9 15.5a5 5 0 0 1 6 0", "M12 19h.01", "M3 3l18 18"],
} as const;

export type GlyphName = keyof typeof GLYPHS;

export function Glyph({ name, size = 20 }: { name: GlyphName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}

/** Small uppercase heading inside the panel. */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="section-label">{children}</div>;
}

/**
 * A rounded segmented control with a highlight that slides to the chosen
 * option. Behaves as a radio group for screen readers.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      className="segmented"
      role="radiogroup"
      aria-label={label}
      style={{ "--n": options.length, "--i": index } as React.CSSProperties}
    >
      <span className="segmented-thumb" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? "on" : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A switchable chip with a pictogram, for the map overlays. */
export function ToggleChip({
  on,
  onChange,
  icon,
  children,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`chip${on ? " on" : ""}`}
      aria-pressed={on}
      onClick={() => onChange(!on)}
    >
      <span className="chip-icon">{icon}</span>
      {children}
    </button>
  );
}
