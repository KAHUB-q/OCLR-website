"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import styles from "./archive-map-title.module.css";

export function ArchiveMapTitle({ title }: { title: string }) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!viewport || !track) return;
    const measure = () => {
      const next = Math.max(0, Math.ceil(track.scrollWidth - viewport.clientWidth));
      setOverflow((previous) => (previous === next ? previous : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(track);
    return () => observer.disconnect();
  }, [title]);

  return (
    <span ref={viewportRef} className={styles.viewport} title={title}>
      <span
        ref={trackRef}
        className={styles.track}
        data-marquee={overflow > 0 ? "true" : undefined}
        style={
          overflow > 0
            ? ({
                "--title-offset": `${-overflow}px`,
                "--title-duration": `${Math.max(4, overflow / 28 + 2)}s`,
              } as CSSProperties)
            : undefined
        }
      >
        {title}
      </span>
    </span>
  );
}
