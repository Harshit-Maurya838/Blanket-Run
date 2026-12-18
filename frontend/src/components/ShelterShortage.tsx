"use client";

import { useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { NumberRoll } from "@/components/number-roll";
import { createInitialMockShelters } from "@/lib/mock-data";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const SHELTERS = createInitialMockShelters();
const SHORT_ID = "s2"; // Yamuna Pushta drops to 6 blankets (illustrative)
const SHORT_TO = 6;

export function ShelterShortage() {
  const root = useRef<HTMLDivElement>(null);
  const [dark, setDark] = useState(false);

  useGSAP(
    () => {
      const alertLines = gsap.utils.toArray<HTMLElement>("[data-alert-line]");
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.set(alertLines, { autoAlpha: 0, y: 8 });
        ScrollTrigger.create({
          trigger: root.current,
          start: "top 65%",
          once: true,
          onEnter: () => {
            setDark(true);
            // The alert prints once the shelter has gone dark.
            gsap.to(alertLines, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.18, ease: "power3.out", delay: 1.1 });
          },
        });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => setDark(true));
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <div ref={root} className="mt-14 grid gap-12 lg:grid-cols-12">
      <div className="lg:col-span-6">
        <table className="w-full text-left text-sm">
          <caption className="pb-4 text-left text-sm text-[var(--mist-2)]">
            Blankets in stock against each shelter&apos;s minimum (illustrative)
          </caption>
          <tbody>
            {SHELTERS.map((s) => {
              const isTarget = s.id === SHORT_ID;
              const blankets = isTarget && dark ? SHORT_TO : s.stock.blankets;
              const short = blankets < s.threshold.blankets;
              return (
                <tr key={s.id} className="border-t border-[var(--fog-3)]" data-short={short}>
                  <td className="py-4 pr-3 align-middle">
                    <span className="kohra-dot" data-lit={!short} aria-hidden="true" />
                  </td>
                  <th
                    scope="row"
                    className={`kohra-racer py-4 pr-4 font-semibold ${short ? "text-[var(--mist-2)]" : "text-[var(--mist)]"}`}
                  >
                    {s.name}
                    {short && <span className="sr-only"> (below minimum)</span>}
                    <span className="block text-xs font-normal text-[var(--mist-2)]">{s.zone}</span>
                  </th>
                  <td className="py-4 text-right font-mono tabular-nums">
                    <span className={`kohra-racer ${short ? "text-[var(--mist-3)]" : "text-[var(--mist)]"}`}>
                      <NumberRoll value={blankets} locales="en-IN" duration={1400} />
                    </span>
                    <span className="text-[var(--mist-2)]"> / {s.threshold.blankets}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-6 max-w-[52ch] text-base leading-relaxed text-[var(--mist-2)]">
          The shelter updates its stock. Once a count drops below the minimum,
          Blanket Run checks what Remora remembers about each volunteer&apos;s
          vehicle, zone and evening, picks one person, and sends the alert
          through SNS.
        </p>
      </div>

      <figure className="lg:col-span-6">
        <div className="bg-[var(--sky)] p-6 font-mono text-sm leading-relaxed text-[var(--mist)] sm:p-8">
          <p data-alert-line className="text-[var(--mist-2)]">
            Subject: [Blanket Run] Shortage at Yamuna Pushta Rain Basera —
            Prasanna matched
          </p>
          <p data-alert-line className="mt-5 text-[var(--sodium)]">
            SHORTAGE ALERT: Yamuna Pushta Rain Basera (Central Delhi)
          </p>
          <p data-alert-line>Needs: blankets: 6/20 (need 14)</p>
          <p data-alert-line>Matched volunteer: Prasanna (SUV)</p>
          <p data-alert-line>
            Why: Check-in: &quot;Got the SUV today, covering Central Delhi after
            7 PM&quot;
          </p>
          <p data-alert-line>
            Open bundle in Central Delhi: #103 (30 Kids Winter Kits at
            Connaught Place Dropoff).
          </p>
        </div>
        <figcaption className="mt-3 text-sm text-[var(--mist-2)]">
          Example alert in the exact format the shortage Lambda sends. The
          values are illustrative.
        </figcaption>
      </figure>
    </div>
  );
}
