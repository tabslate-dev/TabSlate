import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useTranslation } from "@/hooks/use-translation";
import type { PreviewRows } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import { useBookmarksStore } from "@/store/bookmarks-store";
import { useSettingsStore } from "@/store/settings-store";

const PREVIEW_ROW_OPTIONS: readonly PreviewRows[] = [2, 4, 0];

interface DisplayOptionsProps {
  /** The page is the library ("/"), not Favorites. */
  isLibrary: boolean;
}

/**
 * How the list is laid out on this device. Only the options that affect the
 * current page are listed; with none, the button is not rendered.
 */
export function DisplayOptions({ isLibrary }: DisplayOptionsProps) {
  const { t } = useTranslation();
  const display = useSettingsStore((s) => s.display);
  const setDisplayPrefs = useSettingsStore((s) => s.setDisplayPrefs);
  const isCardView = useBookmarksStore((s) => s.viewMode === "grid");
  const showsShelves = useBookmarksStore((s) => s.selectedCollection === "all");

  const offersPreviewRows = isLibrary && showsShelves;
  const offersQuickAccess = isLibrary;
  if (!offersPreviewRows && !isCardView && !offersQuickAccess) {
    return null;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t("displayOptions_label")}>
          <SlidersHorizontal className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3 p-3">
        {offersPreviewRows && (
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-muted-foreground">{t("displayOptions_previewRows")}</div>
            <div role="group" aria-label={t("displayOptions_previewRows")} className="flex rounded-md bg-muted p-0.5">
              {PREVIEW_ROW_OPTIONS.map((rows) => (
                <button
                  key={rows}
                  type="button"
                  aria-pressed={display.previewRows === rows}
                  onClick={() => setDisplayPrefs({ previewRows: rows })}
                  className={cn(
                    "h-7 flex-1 rounded-[5px] text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    display.previewRows === rows ? "bg-card font-medium shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {rows === 0 ? t("displayOptions_allRows") : t("displayOptions_rows", [rows.toString()])}
                </button>
              ))}
            </div>
          </div>
        )}
        {(isCardView || offersQuickAccess) && (
          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">{t("displayOptions_show")}</div>
            {isCardView && (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>{t("displayOptions_cardMeta")}</span>
                <Switch
                  checked={display.showCardMeta}
                  onCheckedChange={(checked) => setDisplayPrefs({ showCardMeta: checked })}
                />
              </label>
            )}
            {offersQuickAccess && (
              <label className="flex items-center justify-between gap-3 text-sm">
                <span>{t("displayOptions_quickAccess")}</span>
                <Switch
                  checked={display.showQuickAccess}
                  onCheckedChange={(checked) => setDisplayPrefs({ showQuickAccess: checked })}
                />
              </label>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
