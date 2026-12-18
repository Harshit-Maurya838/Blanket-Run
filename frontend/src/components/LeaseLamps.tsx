"use client";

import { useEffect, useState } from "react";
import { NumberRoll } from "@/components/number-roll";

const MINUTES = 45;

// Sped-up lease: one lamp per minute of lease, one second per lamp.
export function LeaseLamps() {
  const [left, setLeft] = useState(31);

  useEffect(() => {
    const t = setInterval(
      () => setLeft((n) => (n <= -3 ? MINUTES : n - 1)),
      1000,
    );
    return () => clearInterval(t);
  }, []);

  const swept = left <= 0;

  return (
    <div>
      <div
        className="flex h-24 items-end gap-[3px] sm:gap-1.5"
        role="img"
        aria-label={`Lease with ${Math.max(left, 0)} of ${MINUTES} minutes left`}
      >
        {Array.from({ length: MINUTES }, (_, i) => {
          const elapsed = MINUTES - left;
          const isNow = i === elapsed;
          return (
            <span
              key={i}
              className="kohra-tick relative h-full flex-1"
              data-lit={i >= elapsed}
            >
              {isNow && (
                <span className="absolute -top-7 left-1/2 -translate-x-1/2 font-mono text-xs text-[var(--sodium)]">
                  now
                </span>
              )}
            </span>
          );
        })}
      </div>
      <div className="mt-4 flex justify-between font-mono text-sm tabular-nums text-[var(--mist-2)]">
        <span>claimed</span>
        <span className={swept ? "text-[var(--sodium)]" : ""}>
          {swept
            ? "swept: bundle back to Available"
            : <><NumberRoll value={left} direction="down" duration={600} /> min left</>}
        </span>
        <span>45 min</span>
      </div>
    </div>
  );
}
