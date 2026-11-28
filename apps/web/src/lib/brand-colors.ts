/**
 * Brand-colour choices for company documents (quotes / invoices).
 * These are DATA the customer picks for their own paperwork — not UI tokens.
 * The profile stores `#RRGGBB` (backend validates `^#[0-9A-Fa-f]{6}$`).
 */
export const BRAND_COLOR_PRESETS: readonly string[] = [
  "#1c4e80",
  "#0b6bcb",
  "#0f766e",
  "#15803d",
  "#b45309",
  "#b91c1c",
  "#be185d",
  "#6d28d9",
  "#111827",
];

export const isHexColor = (v: string): boolean => /^#[0-9a-fA-F]{6}$/.test(v.trim());

/** Black or white — whichever is readable on top of the given colour (WCAG relative luminance). */
export function readableOn(hex: string): "#000000" | "#ffffff" {
  if (!isHexColor(hex)) return "#000000";
  const ch = (i: number) => {
    const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * ch(0) + 0.7152 * ch(1) + 0.0722 * ch(2);
  return lum > 0.179 ? "#000000" : "#ffffff";
}
