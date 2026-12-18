"use client";

// Adapted from 21st.dev "Reveal Text" (paceui): https://21st.dev/@paceui/components/reveal-text
// Changes: renders as a heading, lines rise out of a mask, optional scroll trigger, skipped under reduced motion.

import { type ComponentProps, type ElementType, useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);

type RevealTextProps = {
  as?: ElementType;
  /** Reveal when scrolled into view instead of on mount. */
  scroll?: boolean;
  delay?: number;
} & ComponentProps<"div">;

export function RevealText({
  as: Tag = "div",
  scroll = false,
  delay = 0,
  ...props
}: RevealTextProps) {
  const ref = useRef<HTMLElement | null>(null);

  useGSAP(
    () => {
      const el = ref.current;
      if (!el) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const split = SplitText.create(el, { type: "lines", mask: "lines", autoSplit: true,
          onSplit: (self) =>
            gsap.from(self.lines, {
              yPercent: 110,
              duration: 1,
              stagger: 0.12,
              ease: "expo.out",
              delay,
              scrollTrigger: scroll ? { trigger: el, start: "top 85%", once: true } : undefined,
            }),
        });
        return () => split.revert();
      });
      return () => mm.revert();
    },
    { scope: ref },
  );

  return <Tag {...props} ref={ref} />;
}
