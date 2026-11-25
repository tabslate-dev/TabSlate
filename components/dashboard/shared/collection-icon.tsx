import type * as React from "react";
import { Bookmark, BookOpen, Code, Folder, Globe, Heart, Inbox, Palette, Sparkles, Star, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, React.ElementType> = {
  folder: Folder,
  bookmark: Bookmark,
  code: Code,
  palette: Palette,
  wrench: Wrench,
  "book-open": BookOpen,
  sparkles: Sparkles,
  star: Star,
  heart: Heart,
  globe: Globe,
  inbox: Inbox,
};

interface CollectionIconProps {
  /** The icon name a collection stores; unknown names show the folder. */
  icon: string;
  className?: string;
}

export function CollectionIcon({ icon, className }: CollectionIconProps) {
  const Icon = ICON_MAP[icon] ?? Folder;
  return <Icon aria-hidden="true" className={cn("size-4 shrink-0", className)} />;
}
