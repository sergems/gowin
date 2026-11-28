import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useSiteSettings } from "@/contexts/SiteSettingsContext";

interface SlideItem { id: number; url: string; sortOrder: number; }

/** Shared promotional banner carousel used by the home and lottery pages. */
export function BannerSlider({ className = "" }: { className?: string }) {
  const { t } = useSiteSettings();
  const { data: slides = [] } = useQuery<SlideItem[]>({
    queryKey: ["slides"],
    queryFn: () => fetch("/api/slides").then((r) => r.json()),
    staleTime: 2 * 60 * 1000,
  });

  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);

  const next = useCallback(() => setCurrent((c) => (c + 1) % slides.length), [slides.length]);
  const prev = useCallback(() => setCurrent((c) => (c - 1 + slides.length) % slides.length), [slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || paused || hovered) return;
    const id = setInterval(next, 5000);
    return () => clearInterval(id);
  }, [slides.length, paused, hovered, next]);

  useEffect(() => { setCurrent(0); }, [slides.length]);

  if (slides.length === 0) return null;

  return (
    <section
      className={`relative w-full overflow-hidden select-none rounded-xl ${className}`}
      style={{ aspectRatio: "956 / 412" }}
      aria-roledescription="carousel"
      aria-label={t("home.banner_carousel")}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {slides.map((slide, i) => {
        const active = i === current;
        return (
          <img
            key={slide.id}
            src={slide.url}
            alt={active ? t("home.banner_slide").replace("{n}", String(i + 1)) : ""}
            aria-hidden={!active}
            width={956}
            height={412}
            loading={active ? "eager" : "lazy"}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${active ? "opacity-100" : "opacity-0"}`}
            draggable={false}
          />
        );
      })}

      <span className="sr-only" aria-live="polite">
        {t("home.banner_slide").replace("{n}", String(current + 1))}
      </span>

      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={prev}
            aria-label={t("home.banner_prev")}
            className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full w-11 h-11 flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={next}
            aria-label={t("home.banner_next")}
            className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full w-11 h-11 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? t("home.banner_play") : t("home.banner_pause")}
            title={paused ? t("home.banner_play") : t("home.banner_pause")}
            className="absolute right-2 top-2 bg-black/40 hover:bg-black/60 text-white rounded-full w-11 h-11 flex items-center justify-center transition-colors"
          >
            {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
          </button>
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setCurrent(i)}
                aria-label={t("home.banner_slide").replace("{n}", String(i + 1))}
                aria-current={i === current}
                className={`rounded-full transition-all min-w-[24px] min-h-[24px] flex items-center justify-center ${i === current ? "bg-white" : "bg-white/50"}`}
              >
                <span className={`block rounded-full ${i === current ? "w-4 h-1.5 bg-black/40" : "w-1.5 h-1.5 bg-black/50"}`} />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
