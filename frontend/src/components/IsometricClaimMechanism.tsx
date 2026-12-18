"use client";

import { useEffect, useRef, useState } from "react";

// True isometric projection: screen X ~ (x - y), screen Y ~ 0.5*(x + y) - z
const COS = 0.894;
const SIN = 0.447;
const OX = 250;
const OY = 88;

function iso(x: number, y: number, z: number): [number, number] {
  return [OX + (x - y) * COS, OY + (x + y) * SIN - z];
}

function pts(coords: [number, number][]): string {
  return coords.map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`).join(" ");
}

interface BoxProps {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  top: string;
  left: string;
  right: string;
  stroke?: string;
}

function IsoBox({
  x,
  y,
  z,
  dx,
  dy,
  dz,
  top,
  left,
  right,
  stroke = "#354d46",
}: BoxProps) {
  const rightFace = pts([
    iso(x + dx, y, z + dz),
    iso(x + dx, y + dy, z + dz),
    iso(x + dx, y + dy, z),
    iso(x + dx, y, z),
  ]);
  const leftFace = pts([
    iso(x, y + dy, z + dz),
    iso(x + dx, y + dy, z + dz),
    iso(x + dx, y + dy, z),
    iso(x, y + dy, z),
  ]);
  const topFace = pts([
    iso(x, y, z + dz),
    iso(x + dx, y, z + dz),
    iso(x + dx, y + dy, z + dz),
    iso(x, y + dy, z + dz),
  ]);

  return (
    <g>
      <polygon
        points={rightFace}
        fill={right}
        stroke={stroke}
        strokeWidth={0.85}
        strokeLinejoin="round"
      />
      <polygon
        points={leftFace}
        fill={left}
        stroke={stroke}
        strokeWidth={0.85}
        strokeLinejoin="round"
      />
      <polygon
        points={topFace}
        fill={top}
        stroke={stroke}
        strokeWidth={0.85}
        strokeLinejoin="round"
      />
    </g>
  );
}

// Cycle: 0->1 over 3.2s, hold 1.0s at expired, reset to 0 and hold 0.6s locked
const SWEEP_MS = 3200;
const EXPIRED_HOLD_MS = 1000;
const LOCKED_HOLD_MS = 600;
const CYCLE_MS = LOCKED_HOLD_MS + SWEEP_MS + EXPIRED_HOLD_MS;

export function IsometricClaimMechanism() {
  const [progress, setProgress] = useState(0.35);
  const [playing, setPlaying] = useState(true);
  const startRef = useRef<number | null>(null);

  useEffect(() => {
    if (!playing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rafId = 0;
    startRef.current = null;

    const step = (ts: number) => {
      if (startRef.current === null) {
        startRef.current = ts - LOCKED_HOLD_MS;
      }
      const elapsed = (ts - startRef.current) % CYCLE_MS;
      if (elapsed < LOCKED_HOLD_MS) {
        setProgress(0);
      } else if (elapsed < LOCKED_HOLD_MS + SWEEP_MS) {
        setProgress((elapsed - LOCKED_HOLD_MS) / SWEEP_MS);
      } else {
        setProgress(1);
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [playing]);

  const minutes = Math.round(progress * 45);
  const isExpired = minutes >= 45;

  // Smooth bolt retraction right at expiry (43m -> 45m)
  const retractFactor = Math.min(1, Math.max(0, (progress - 0.94) / 0.06));
  const boltOffset = -26 * retractFactor;
  const gateHeight = 26 - 20 * retractFactor;

  const needleX = 58 + progress * 140;

  const ticks = Array.from({ length: 10 }, (_, i) => {
    const tx = 58 + (i / 9) * 140;
    const isMajor = i % 3 === 0;
    const p1 = iso(tx, 146, 19.2);
    const p2 = iso(tx, isMajor ? 156 : 152, 19.2);
    return { p1, p2, isMajor, label: isMajor ? `${i * 5}m` : null, tx };
  });

  const needleBase = iso(needleX, 134, 21);
  const needleTip = iso(needleX, 149, 21);

  return (
    <div className="overflow-hidden rounded-2xl border border-[#e2e2da] bg-white">
      <div className="flex items-center justify-between border-b border-[#e2e2da] bg-[#efefe9]/70 px-4 py-2.5">
        <span className="font-mono text-xs font-medium text-[#5c5c54]">
          DynamoDB lock &amp; EventBridge lease
        </span>
        <span
          className={`rounded-md border px-2 py-0.5 font-mono text-xs font-medium ${
            isExpired
              ? "border-[#bfe0ce] bg-[#eaf5ef] text-[#145335]"
              : "border-[#f4d4a6] bg-[#fef3e2] text-[#8a3c06]"
          }`}
        >
          {isExpired
            ? "EXPIRED -> AVAILABLE"
            : `LOCKED (${45 - minutes}m left)`}
        </span>
      </div>

      <div className="bg-[#f9f9f6] px-3 pt-3">
        <svg
          viewBox="35 45 430 245"
          className="h-auto w-full select-none"
          role="img"
          aria-label="Isometric cutaway of Blanket Run's atomic bundle lock and 45-minute lease dial"
        >
          {/* 4 Bench Feet */}
          <IsoBox x={24} y={24} z={0} dx={14} dy={14} dz={8} top="#7b9380" left="#53695d" right="#354c42" />
          <IsoBox x={202} y={24} z={0} dx={14} dy={14} dz={8} top="#7b9380" left="#53695d" right="#354c42" />
          <IsoBox x={24} y={152} z={0} dx={14} dy={14} dz={8} top="#7b9380" left="#53695d" right="#354c42" />
          <IsoBox x={202} y={152} z={0} dx={14} dy={14} dz={8} top="#7b9380" left="#53695d" right="#354c42" />

          {/* Main Instrument Chassis */}
          <IsoBox x={20} y={20} z={8} dx={200} dy={150} dz={10} top="#e0e6d2" left="#9daa94" right="#73877a" />
          {/* Recessed Deck */}
          <IsoBox x={30} y={30} z={18} dx={180} dy={130} dz={2} top="#7b9380" left="#53695d" right="#354c42" />

          {/* Left: Lock Housing (DynamoDB ConditionExpression) */}
          <IsoBox x={42} y={44} z={20} dx={44} dy={56} dz={28} top="#e0e6d2" left="#9daa94" right="#73877a" />
          <IsoBox x={48} y={50} z={48} dx={32} dy={44} dz={5} top="#7b9380" left="#53695d" right="#354c42" />

          {/* Sliding Lock Bolt (engages into Bundle #101 crate when locked) */}
          <IsoBox
            x={86 + boltOffset}
            y={64}
            z={30}
            dx={42}
            dy={16}
            dz={10}
            top={isExpired ? "#939e89" : "#edca86"}
            left={isExpired ? "#728474" : "#c18b59"}
            right={isExpired ? "#53695d" : "#8d6a4a"}
          />

          {/* Center-Right: Bundle #101 Supply Crate */}
          <IsoBox x={118} y={42} z={20} dx={62} dy={60} dz={34} top="#edca86" left="#c18b59" right="#8d6a4a" />
          <IsoBox x={132} y={41} z={20} dx={8} dy={62} dz={35} top="#d9480f" left="#b83b0a" right="#8a2c07" />
          <IsoBox x={158} y={41} z={20} dx={8} dy={62} dz={35} top="#d9480f" left="#b83b0a" right="#8a2c07" />

          {/* Secondary Claim Gate (blocks 2nd volunteer with 409 when locked) */}
          <IsoBox
            x={190}
            y={54}
            z={20}
            dx={10}
            dy={36}
            dz={gateHeight}
            top={isExpired ? "#bfe0ce" : "#f3b7c2"}
            left={isExpired ? "#1b6b45" : "#be123c"}
            right={isExpired ? "#145335" : "#881337"}
          />

          {/* Front: Isometric 0-45m Lease Scale Plate */}
          <IsoBox x={46} y={136} z={20} dx={164} dy={22} dz={2} top="#e0e6d2" left="#9daa94" right="#73877a" />

          {ticks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={t.p1[0]}
                y1={t.p1[1]}
                x2={t.p2[0]}
                y2={t.p2[1]}
                stroke="#354d46"
                strokeWidth={t.isMajor ? 1.1 : 0.7}
                strokeLinecap="round"
              />
              {t.label && (
                <text
                  x={t.p2[0] - 6}
                  y={t.p2[1] + 9}
                  fill="#354d46"
                  fontSize="7.5"
                  fontFamily="monospace"
                >
                  {t.label}
                </text>
              )}
            </g>
          ))}

          {/* Moving Lease Needle */}
          <line
            x1={needleBase[0]}
            y1={needleBase[1]}
            x2={needleTip[0]}
            y2={needleTip[1]}
            stroke="#d9480f"
            strokeWidth={2.6}
            strokeLinecap="round"
          />
          <circle
            cx={needleBase[0]}
            cy={needleBase[1]}
            r={2.5}
            fill="#d9480f"
            stroke="#354d46"
            strokeWidth={0.7}
          />
        </svg>
      </div>

      {/* Control Bar */}
      <div className="border-t border-[#e2e2da] bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="btn-tactile rounded-md border border-[#e2e2da] bg-[#f6f6f3] px-2 py-0.5 text-[11px] font-medium text-[#171714] hover:border-[#c8c8be]"
            >
              {playing ? "Pause" : "Play"}
            </button>
            <label
              htmlFor="lease-slider"
              className="text-xs font-medium text-[#171714]"
            >
              Elapsed lease
            </label>
          </div>
          <span className="font-mono text-xs tabular-nums text-[#5c5c54]">
            {minutes}m / 45m · 2nd claim:{" "}
            <strong className={isExpired ? "text-[#145335]" : "text-[#881337]"}>
              {isExpired ? "200 OK" : "409 Conflict"}
            </strong>
          </span>
        </div>
        <input
          id="lease-slider"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={progress}
          onChange={(e) => {
            setPlaying(false);
            setProgress(Number(e.target.value));
          }}
          className="mt-2 h-1.5 w-full cursor-pointer accent-[#d9480f]"
        />
      </div>
    </div>
  );
}
