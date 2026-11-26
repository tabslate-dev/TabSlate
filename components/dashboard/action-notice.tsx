import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useTranslation } from "@/hooks/use-translation";
import { isEditableTarget } from "@/lib/editable-target";
import { isMacPlatform } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useActionNoticeStore } from "@/store/action-notice-store";

/**
 * The dashboard's one floating notice (the top-centre Alert from CLAUDE.md),
 * mounted once by TabsDndProvider. A notice belongs to the page that raised
 * it: it goes away when the route changes. While it offers an undo, Cmd+Z on
 * macOS and Ctrl+Z elsewhere trigger it, unless the key is typed in a field.
 * An undo that throws or rejects is reported with an error notice, which does
 * not offer the undo again.
 */
export function ActionNotice() {
  const { t } = useTranslation();
  const notice = useActionNoticeStore((s) => s.notice);
  const show = useActionNoticeStore((s) => s.show);
  const dismiss = useActionNoticeStore((s) => s.dismiss);
  const pause = useActionNoticeStore((s) => s.pause);
  const resume = useActionNoticeStore((s) => s.resume);
  const takeUndo = useActionNoticeStore((s) => s.takeUndo);
  const { pathname } = useLocation();

  // Runs when the route changes and when this component unmounts.
  React.useEffect(() => () => dismiss(), [pathname, dismiss]);

  const handleUndo = React.useCallback(async () => {
    const undo = takeUndo();
    if (!undo) {
      return;
    }
    try {
      show(await undo());
    } catch {
      show({ tone: "error", message: t("actionNotice_undoFailed") });
    }
  }, [takeUndo, show, t]);

  const hasUndo = notice?.undo !== undefined;
  React.useEffect(() => {
    if (!hasUndo) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      const modifier = isMacPlatform() ? event.metaKey : event.ctrlKey;
      if (!modifier || event.shiftKey || event.altKey || event.key.toLowerCase() !== "z") {
        return;
      }
      if (event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }
      event.preventDefault();
      void handleUndo();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasUndo, handleUndo]);

  if (!notice) {
    return null;
  }

  const Icon = notice.tone === "error" ? AlertCircle : notice.tone === "info" ? Info : CheckCircle2;
  const variant = notice.tone === "error" ? "destructive" : notice.tone === "info" ? "info" : "default";
  const interactive = notice.link !== undefined || notice.undo !== undefined;

  return (
    <Alert
      role="status"
      variant={variant}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className={cn(
        "fixed top-4 left-1/2 -translate-x-1/2 z-100 w-auto shadow-lg animate-in fade-in slide-in-from-top-2 whitespace-nowrap",
        interactive ? "pointer-events-auto" : "pointer-events-none",
      )}
    >
      <Icon />
      <AlertDescription className="flex items-center gap-2">
        <span>{notice.message}</span>
        {notice.undo && (
          <button
            type="button"
            data-notice-undo
            onClick={() => void handleUndo()}
            className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("actionNotice_undo")}
          </button>
        )}
        {notice.link && (
          <Link to={notice.link.to} className="font-medium text-foreground underline underline-offset-4">
            {notice.link.label}
          </Link>
        )}
      </AlertDescription>
    </Alert>
  );
}
