import * as React from "react";
import { Sparkles } from "lucide-react";
import { CARD_SURFACE_CLASSES } from "@/components/dashboard/bookmark-card/card-state";
import { FaviconImage } from "@/components/ui/favicon-image";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";
import { useAdsStore, type Ad } from "@/store/ads-store";

/** One draw per page load, so the card shows the same ad for as long as the page is open. */
const PAGE_SEED = Math.random();

/** The ad at `seed`'s share of the list; `seed` is in [0, 1]. */
export function pickSponsoredAd(ads: readonly Ad[], seed: number): Ad | null {
  if (ads.length === 0) {
    return null;
  }
  return ads[Math.min(ads.length - 1, Math.floor(seed * ads.length))] ?? null;
}

/** The homepage ad of this page load, or null when there is none. */
export function useSponsoredAd(): Ad | null {
  const ads = useAdsStore((s) => s.homepageAds);
  return React.useMemo(() => pickSponsoredAd(ads, PAGE_SEED), [ads]);
}

interface SponsoredCardProps {
  ad: Ad;
  className?: string;
}

/** A single quiet ad: icon, title, one line of text and the "Sponsored" mark. It opens in this tab, like the old banner. */
export function SponsoredCard({ ad, className }: SponsoredCardProps) {
  const { t } = useTranslation();
  return (
    <a
      href={ad.websiteUrl}
      rel="noopener noreferrer sponsored"
      data-sponsored-card={ad.id}
      className={cn(
        "flex h-[60px] w-[236px] shrink-0 items-center gap-2.5 rounded-[10px] px-3 transition-shadow duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        CARD_SURFACE_CLASSES,
        className,
      )}
    >
      <span className={cn("flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br", ad.gradient)}>
        {ad.iconUrl ? (
          <FaviconImage src={ad.iconUrl} className="size-5 object-contain" />
        ) : (
          <Sparkles aria-hidden="true" className={cn("size-4", ad.iconColor)} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="min-w-0 truncate text-[13px] font-medium leading-[18px]">{ad.title}</span>
          <span className="shrink-0 rounded bg-muted px-1 text-[10px] leading-4 text-muted-foreground">
            {t("sponsoredCard_label")}
          </span>
        </span>
        <span className="block truncate text-[11.5px] leading-4 text-muted-foreground">{ad.description}</span>
      </span>
    </a>
  );
}
