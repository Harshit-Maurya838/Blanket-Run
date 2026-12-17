"use client";

import { useState } from "react";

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
  // Right face (x = x + dx)
  const rightFace = pts([
    iso(x + dx, y, z + dz),
    iso(x + dx, y + dy, z + dz),
    iso(x + dx, y + dy, z),
    iso(x + dx, y, z),
  ]);
  // Left face (y = y + dy)
  const leftFace = pts([
    iso(x, y + dy, z + dz),
    iso(x + dx, y + dy, z + dz),
    iso(x + dx, y + dy, z),
    iso(x, y + dy, z),
  ]);
  // Top face (z = z + dz)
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

export function IsometricClaimMechanism() {
  // Normalized lease progress [0, 1] -> 0m to 45m
  const [progress, setProgress] = useState(0.35);

  const minutes = Math.round(progress * 45);
  const isExpired = minutes >= 45;

  // Bolt travel: seated inside crate (offset = 0) while locked, retracts (-26) when expired
  const boltOffset = isExpired ? -26 : 0;
  // Needle travels along the printed scale from x = 58 to x = 198
  const needleX = 58 + progress * 140;

  // Scale ticks along the front deck (y = 148..158, z = 19)
  const ticks = Array.from({ length: 10 }, (_, i) => {
    const tx = 58 + (i / 9) * 140;
    const isMajor = i % 3 === 0;
    const p1 = iso(tx, 146, 19.2);
    const p2 = iso(tx, isMajor ? 156 : 152, 19.2);
    return { p1, p2, isMajor, label: isMajor ? `${i * 5}m` : null, tx };
  });

  // Needle line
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
          {isExpired ? "EXPIRED -> AVAILABLE" : `LOCKED (${45 - minutes}m left)`}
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
          {/* Lock Housing Cap */}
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
          {/* Crate Straps */}
          <IsoBox x={132} y={41} z={20} dx={8} dy={62} dz={35} top="#d9480f" left="#b83b0a" right="#8a2c07" />
          <IsoBox x={158} y={41} z={20} dx={8} dy={62} dz={35} top="#d9480f" left="#b83b0a" right="#8a2c07" />

          {/* Secondary Claim Gate (blocks 2nd volunteer with 409 when locked) */}
          <IsoBox
            x={190}
            y={54}
            z={20}
            dx={10}
            dy={36}
            dz={isExpired ? 6 : 26}
            top={isExpired ? "#bfe0ce" : "#f3b7c2"}
            left={isExpired ? "#1b6b45" : "#be123c"}
            right={isExpired ? "#145335" : "#881337"}
          />

          {/* Front: Isometric 0-45m Lease Scale Plate */}
          <IsoBox x={46} y={136} z={20} dx={164} dy={22} dz={2} top="#e0e6d2" left="#9daa94" right="#73877a" />

          {/* Scale Ticks */}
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

      {/* Single Working Control Tied to Physical Quantity */}
      <div className="border-t border-[#e2e2da] bg-white px-4 py-3">
        <div className="flex items-center justify-between gap-4">
          <label
            htmlFor="lease-slider"
            className="text-xs font-medium text-[#171714]"
          >
            Simulate elapsed lease
          </label>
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
          onChange={(e) => setProgress(Number(e.target.value))}
          className="mt-2 h-1.5 w-full cursor-pointer accent-[#d9480f]"
        />
      </div>
    </div>
  );
}
