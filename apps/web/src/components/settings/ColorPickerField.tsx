import { cn } from "@site-secure/ui";
import { Check, Palette } from "lucide-react";
import { useId } from "react";
import { he } from "../../i18n/he";
import { BRAND_COLOR_PRESETS, isHexColor, readableOn } from "../../lib/brand-colors";

/**
 * Pick a colour instead of typing its hex: preset swatches + the native colour picker.
 * Value is `#rrggbb` (or "" when `clearable` and nothing chosen) — same string the field stored before.
 */
export function ColorPickerField({
  id,
  label,
  value,
  onChange,
  clearable = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
  clearable?: boolean;
}) {
  const labelId = useId();
  const current = value.trim().toLowerCase();
  const valid = isHexColor(current);
  const isPreset = BRAND_COLOR_PRESETS.includes(current);

  return (
    <div className="settings-field-block" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="settings-field-label">
        {label}
      </span>

      <div role="radiogroup" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {BRAND_COLOR_PRESETS.map((hex) => {
          const selected = hex === current;
          return (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={he.companyColorNames[hex] ?? hex}
              title={he.companyColorNames[hex] ?? hex}
              onClick={() => onChange(hex)}
              style={{ backgroundColor: hex, color: readableOn(hex) }}
              className={cn(
                "inline-flex size-12 items-center justify-center rounded-full border border-border",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                selected && "outline-2 outline-offset-2 outline-fg",
              )}
            >
              {selected ? <Check className="size-5" aria-hidden /> : null}
            </button>
          );
        })}

        {/* custom colour: the whole 48px circle is the native picker */}
        <label
          className={cn(
            "relative inline-flex size-12 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-border",
            "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus",
            valid && !isPreset ? "outline-2 outline-offset-2 outline-fg" : "bg-bg-subtle text-fg-muted",
          )}
          style={valid && !isPreset ? { backgroundColor: current, color: readableOn(current) } : undefined}
          title={he.companyColorCustom}
        >
          {valid && !isPreset ? <Check className="size-5" aria-hidden /> : <Palette className="size-5" aria-hidden />}
          <input
            id={id}
            type="color"
            aria-label={`${label} — ${he.companyColorCustom}`}
            value={valid ? current : BRAND_COLOR_PRESETS[0]}
            onChange={(ev) => onChange(ev.target.value.toLowerCase())}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      <div className="flex min-h-[var(--tap-target)] items-center gap-3">
        <span
          aria-hidden
          className="size-6 shrink-0 rounded-full border border-border"
          style={valid ? { backgroundColor: current } : undefined}
        />
        <span className={cn("text-body", valid ? "text-fg ltr-meta" : "text-fg-muted")} data-testid={`${id}-value`}>
          {value.trim() ? value.trim().toUpperCase() : he.companyColorNone}
        </span>
        {clearable && value.trim() ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="ms-auto inline-flex min-h-[var(--tap-target)] items-center px-2 text-body font-medium text-action-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {he.companyColorClear}
          </button>
        ) : null}
      </div>
    </div>
  );
}
