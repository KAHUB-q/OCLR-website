"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import styles from "./draft-roster-name.module.css";

export function DraftRosterMarquee({ text }: { text: string }) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const name = nameRef.current;
    if (!viewport || !name) return;

    const measure = () => {
      setOverflow(Math.max(0, name.offsetWidth - viewport.clientWidth));
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(name);
    return () => observer.disconnect();
  }, [text]);

  const scrolling = overflow > 1;
  return (
    <span
      className={styles.viewport}
      ref={viewportRef}
      title={scrolling ? text : undefined}
    >
      <span
        className={styles.name}
        ref={nameRef}
        data-overflow={scrolling || undefined}
        style={
          scrolling
            ? ({
                "--name-offset": `-${overflow}px`,
                "--name-duration": `${Math.max(2.5, overflow / 28 + 1)}s`,
              } as CSSProperties)
            : undefined
        }
      >
        {text}
      </span>
    </span>
  );
}

export function DraftRosterName({
  osuId,
  username,
}: {
  osuId: number;
  username: string;
}) {
  return (
    <a
      className="context-link"
      href={`https://osu.ppy.sh/users/${osuId}`}
      title={username}
    >
      <DraftRosterMarquee text={username} />
    </a>
  );
}
