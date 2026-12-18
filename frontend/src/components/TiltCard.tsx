"use client";

import { useRef, useState } from "react";

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  maxTiltDeg?: number;
}

export function TiltCard({
  children,
  className = "",
  maxTiltDeg = 3.5,
}: TiltCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, mx: 50, my: 50, active: false });

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    const ry = (px - 0.5) * maxTiltDeg * 2;
    const rx = -(py - 0.5) * maxTiltDeg * 2;
    setTilt({
      rx,
      ry,
      mx: px * 100,
      my: py * 100,
      active: true,
    });
  };

  const handleLeave = () => {
    setTilt((prev) => ({ ...prev, rx: 0, ry: 0, active: false }));
  };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        transform: tilt.active
          ? `perspective(1100px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`
          : "perspective(1100px) rotateX(0deg) rotateY(0deg)",
        transition: tilt.active
          ? "transform 110ms cubic-bezier(0.16, 1, 0.3, 1)"
          : "transform 260ms cubic-bezier(0.16, 1, 0.3, 1)",
      }}
      className={`tilt-surface relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-200"
        style={{
          opacity: tilt.active ? 1 : 0,
          background: `radial-gradient(480px circle at ${tilt.mx}% ${tilt.my}%, rgba(37, 99, 235, 0.07), transparent 65%)`,
        }}
      />
      {children}
    </div>
  );
}
