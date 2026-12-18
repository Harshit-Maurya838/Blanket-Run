"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(useGSAP, ScrollTrigger);

// The road is laid as you travel: lit sodium behind the marker, unlit fog ahead.
export function RoadLine() {
  const lit = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const el = lit.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.fromTo(
        el,
        { scaleY: 0 },
        {
          scaleY: 1,
          ease: "none",
          scrollTrigger: { trigger: el.parentElement, start: "top 50%", end: "bottom 50%", scrub: 0.4 },
        },
      );
    });
    return () => mm.revert();
  });

  return (
    <>
      <div className="absolute inset-y-0 left-0 w-[3px] bg-[var(--fog-4)]" />
      <div ref={lit} className="absolute inset-y-0 left-0 w-[3px] origin-top scale-y-0 bg-[var(--sodium)] motion-reduce:scale-y-0" />
    </>
  );
}
