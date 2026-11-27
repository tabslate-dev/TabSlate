import * as React from "react";
import { useTheme, type Theme } from "@/lib/theme";
import { useTranslation } from "@/hooks/use-translation";
import { Button } from "@/components/ui/button";
import { Sun, Moon, Monitor } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TooltipProvider
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** The message that names each theme. The menu items and the tooltip both read it, so they always say the same word. */
const THEME_NAME_KEYS: Record<Theme, string> = {
  light: "themeToggle_light",
  dark: "themeToggle_dark",
  system: "themeToggle_system",
};

export function ThemeToggle() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <TooltipProvider>
        <Tooltip>
          <DropdownMenuTrigger asChild>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="size-8"
              >
                {theme === "light" && <Sun className="size-[1.2rem] scale-100 transition-all" />}
                {theme === "dark" && <Moon className="size-[1.2rem] scale-100 transition-all text-blue-400" />}
                {theme === "system" && <Monitor className="size-[1.2rem] scale-100 transition-all text-primary" />}
                <span className="sr-only">{t("themeToggle_selectTheme")}</span>
              </Button>
            </TooltipTrigger>
          </DropdownMenuTrigger>
          <TooltipContent side="bottom">
            <p className="text-xs">{t("themeToggle_tooltip", [t(THEME_NAME_KEYS[theme])])}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setTheme("light")}>
          <Sun className="mr-2 size-4" />
          <span>{t(THEME_NAME_KEYS.light)}</span>
          {theme === "light" && <span className="ml-auto size-1.5 rounded-full bg-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          <Moon className="mr-2 size-4" />
          <span>{t(THEME_NAME_KEYS.dark)}</span>
          {theme === "dark" && <span className="ml-auto size-1.5 rounded-full bg-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          <Monitor className="mr-2 size-4" />
          <span>{t(THEME_NAME_KEYS.system)}</span>
          {theme === "system" && <span className="ml-auto size-1.5 rounded-full bg-primary" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

