import type * as React from "react";
import { Check } from "lucide-react";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

interface SelectionBadgeProps {
  title: string;
  checked: boolean;
  /** Shown without hovering, i.e. while any bookmark of the view is selected. */
  visible: boolean;
  /** "corner" sticks out of a card's top-left corner; "leading" sits at the start of a list row. */
  placement: "corner" | "leading";
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
}

/**
 * The selection control of a card. It never replaces the site icon. The
 * `before` box extends the clickable area 6px beyond the visible circle.
 */
export function SelectionBadge({ title, checked, visible, placement, onClick }: SelectionBadgeProps) {
  const { t } = useTranslation();
  const corner = placement === "corner";
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={t("bookmarkCard_select", [title])}
      data-no-drag=""
      data-selection-badge={placement}
      onClick={onClick}
      className={cn(
        "z-[3] flex shrink-0 items-center justify-center rounded-full transition-opacity duration-[120ms] before:absolute before:-inset-1.5 before:content-[''] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        corner ? "absolute -left-[5px] -top-[5px] size-4" : "relative size-3.5",
        checked && "bg-selection text-selection-foreground",
        checked && corner && "shadow-[0_0_0_2px_var(--canvas)]",
        !checked && "text-transparent hover:text-selection",
        !checked && corner && "bg-card shadow-[inset_0_0_0_1.5px_var(--muted-foreground),0_1px_2px_rgb(0_0_0/0.12)] hover:shadow-[inset_0_0_0_1.5px_var(--selection),0_1px_2px_rgb(0_0_0/0.12)]",
        !checked && !corner && "shadow-[inset_0_0_0_1.5px_var(--muted-foreground)] hover:shadow-[inset_0_0_0_1.5px_var(--selection)]",
        !checked && !visible && "opacity-0 group-hover:opacity-100",
      )}
    >
      <Check className={corner ? "size-2.5" : "size-[9px]"} strokeWidth={3} />
    </button>
  );
}
