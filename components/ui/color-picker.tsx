import { cn } from "@/lib/utils";
import { TAB_GROUP_COLOR_KEYS, TAB_GROUP_COLORS, type TabGroupColor } from "@/lib/chrome/tab-groups";
import { useTranslation } from "@/hooks/use-translation";

/** The message that names each Chrome tab group color. Typed by color, so a new color cannot be added without a label. */
const COLOR_LABEL_KEYS: Record<TabGroupColor, string> = {
  grey: "colorPicker_grey",
  blue: "colorPicker_blue",
  red: "colorPicker_red",
  yellow: "colorPicker_yellow",
  green: "colorPicker_green",
  pink: "colorPicker_pink",
  purple: "colorPicker_purple",
  cyan: "colorPicker_cyan",
  orange: "colorPicker_orange",
};

interface ColorPickerProps {
  value: TabGroupColor;
  onChange: (color: TabGroupColor) => void;
  /** Dot size. "sm" = size-4, "md" = size-5. Defaults to "md". */
  size?: "sm" | "md";
}

export function ColorPicker({ value, onChange, size = "md" }: ColorPickerProps) {
  const { t } = useTranslation();
  const dotClass = size === "sm" ? "size-4" : "size-5";
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {TAB_GROUP_COLOR_KEYS.map((color) => (
        <button
          key={color}
          type="button"
          title={t(COLOR_LABEL_KEYS[color])}
          onClick={() => onChange(color)}
          className={cn(
            dotClass,
            "rounded-full transition-all hover:scale-110 ring-offset-1",
            value === color && "ring-2 ring-offset-background"
          )}
          style={{
            backgroundColor: TAB_GROUP_COLORS[color],
            outline: value === color ? `2px solid ${TAB_GROUP_COLORS[color]}` : "none",
            outlineOffset: "2px",
          }}
        />
      ))}
    </div>
  );
}
