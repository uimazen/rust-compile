import { useEffect, useRef, useState } from "react";

interface HeroBackdropProps {
  url: string | null;
}

type Slot = 0 | 1;

/**
 * Cinematic full-bleed backdrop. Artwork is preloaded off-screen and only
 * swapped in once decoded, so focus changes crossfade with no flash.
 */
export function HeroBackdrop({ url }: HeroBackdropProps) {
  const [slots, setSlots] = useState<[string | null, string | null]>([null, null]);
  const [front, setFront] = useState<Slot | null>(null);
  const shownRef = useRef<string | null>(null);
  const frontRef = useRef<Slot>(1);

  useEffect(() => {
    if (url === shownRef.current) return;

    if (!url) {
      shownRef.current = null;
      setFront(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const next: Slot = frontRef.current === 0 ? 1 : 0;
      frontRef.current = next;
      shownRef.current = url;
      setSlots((prev) => {
        const copy: [string | null, string | null] = [prev[0], prev[1]];
        copy[next] = url;
        return copy;
      });
      setFront(next);
    };
    img.onerror = () => {
      if (cancelled) return;
      shownRef.current = null;
      setFront(null);
    };
    img.src = url;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [url]);

  return (
    <div className="hero-backdrop-layer" aria-hidden="true">
      <div className="hero-ambient-fallback" />
      {([0, 1] as Slot[]).map((slot) => {
        const src = slots[slot];
        if (!src) return null;
        return (
          <img
            key={`${slot}-${src}`}
            src={src}
            alt=""
            draggable={false}
            className={`hero-backdrop-img ${front === slot ? "is-front" : "is-back"}`}
          />
        );
      })}
      <div className="hero-bloom" />
      <div className="hero-scrim" />
      <div className="hero-vignette" />
      <div className="hero-grain" />
    </div>
  );
}
