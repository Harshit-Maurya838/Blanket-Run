"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Copy,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
} from "lucide-react";
import { TiltCard } from "@/components/TiltCard";
import {
  WinterBeaconScene,
  type CameraPreset,
  type RaceState,
} from "@/components/WinterBeaconScene";
import { BackendFlowSection } from "@/components/BackendFlowSection";

type ScenarioId = "race" | "claimed" | "expired";

interface ShelterRow {
  id: string;
  name: string;
  zone: string;
  stock: number;
  min: number;
  match: "Harshit" | "Prasanna";
  checkin: string;
  bundle: string;
}

const INITIAL_SHELTERS: ShelterRow[] = [
  {
    id: "s1",
    name: "AIIMS Night Shelter",
    zone: "South Delhi",
    stock: 18,
    min: 15,
    match: "Harshit",
    checkin: "Got a car today, covering South Delhi after 7 PM",
    bundle: "#101",
  },
  {
    id: "s2",
    name: "Yamuna Pushta Rain Basera",
    zone: "Central Delhi",
    stock: 14,
    min: 20,
    match: "Prasanna",
    checkin: "Driving SUV through Central Delhi until midnight",
    bundle: "#103",
  },
  {
    id: "s3",
    name: "Kashmere Gate Shelter #4",
    zone: "North Delhi",
    stock: 22,
    min: 15,
    match: "Prasanna",
    checkin: "SUV free for North & Central Delhi late-night drops",
    bundle: "#104",
  },
  {
    id: "s4",
    name: "Anand Vihar Transit Shelter",
    zone: "East Delhi",
    stock: 16,
    min: 12,
    match: "Harshit",
    checkin: "Hatchback available for East Delhi overflow runs",
    bundle: "#103",
  },
];

const SCENARIO_COPY: Record<
  ScenarioId,
  {
    description: string;
    initialRow: string;
    left: { title: string; code: string; ok: boolean; ms: number; note: string };
    right: { title: string; code: string; ok: boolean; ms: number; note: string };
  }
> = {
  race: {
    description:
      "Both volunteers submit UpdateItem at the same instant. DynamoDB serializes the conditional check—only the first write succeeds.",
    initialRow: "Bundle #101 · status = AVAILABLE · claimedBy = (unset)",
    left: {
      title: "Harshit · Hatchback Car",
      code: "200 OK",
      ok: true,
      ms: 17,
      note: "Condition passed. Set status=LOCKED, lease=45m.",
    },
    right: {
      title: "Prasanna · SUV",
      code: "409 Conflict",
      ok: false,
      ms: 23,
      note: "ConditionalCheckFailedException. Duplicate drive prevented.",
    },
  },
  claimed: {
    description:
      "Bundle #101 is already locked by Harshit. Any subsequent claim fails immediately without touching the active lease.",
    initialRow: "Bundle #101 · status = LOCKED · claimedBy = harshit",
    left: {
      title: "Harshit (existing holder)",
      code: "LOCKED",
      ok: true,
      ms: 12,
      note: "Holds active 45m pickup lease until confirmed or expired.",
    },
    right: {
      title: "Prasanna · SUV",
      code: "409 Conflict",
      ok: false,
      ms: 19,
      note: "attribute_not_exists(claimedBy) evaluated false.",
    },
  },
  expired: {
    description:
      "After EventBridge sweeps an unconfirmed 45m lease back to AVAILABLE, the next volunteer claim succeeds cleanly.",
    initialRow: "Bundle #101 · status = AVAILABLE (swept by EventBridge)",
    left: {
      title: "EventBridge Sweep",
      code: "RELEASED",
      ok: true,
      ms: 15,
      note: "claimExpiresAt < now cleared claimedBy & reset status.",
    },
    right: {
      title: "Prasanna · SUV",
      code: "200 OK",
      ok: true,
      ms: 18,
      note: "Condition passed on swept bundle. New 45m lease started.",
    },
  },
};

export function LandingPage() {
  // Hero 3D & Race State
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("hero");
  const [raceState, setRaceState] = useState<RaceState>("idle");
  const [winner, setWinner] = useState<"harshit" | "prasanna" | null>(null);
  const [latencies, setLatencies] = useState<{ h: number; p: number } | null>(
    null,
  );

  // Section 01 State
  const [scenario, setScenario] = useState<ScenarioId>("race");
  const [replayKey, setReplayKey] = useState(0);
  const [copiedCondition, setCopiedCondition] = useState(false);

  // Section 02 Lease Dial State (0..45 elapsed minutes)
  const [elapsedMin, setElapsedMin] = useState(14);
  const [dialPlaying, setDialPlaying] = useState(false);

  // Section 03 Shelters & SNS State
  const [shelters, setShelters] = useState<ShelterRow[]>(INITIAL_SHELTERS);
  const [selectedShelterId, setSelectedShelterId] = useState("s2");
  const [copiedAlert, setCopiedAlert] = useState(false);

  const fireHeroRace = () => {
    if (raceState === "racing") return;

    const launch = () => {
      setWinner(null);
      setRaceState("racing");
      const nextWinner = winner === "harshit" ? "prasanna" : "harshit";
      const winMs = 14 + Math.floor(Math.random() * 9); // 14-22ms
      const loseMs = winMs + 3 + Math.floor(Math.random() * 8); // +3-10ms

      setTimeout(() => {
        setWinner(nextWinner);
        setLatencies(
          nextWinner === "harshit"
            ? { h: winMs, p: loseMs }
            : { h: loseMs, p: winMs },
        );
        setRaceState("settled");
      }, 620);
    };

    if (raceState === "settled") {
      // Smoothly return cars to starting pads before launching the next race
      setRaceState("idle");
      setWinner(null);
      setLatencies(null);
      setTimeout(launch, 420);
      return;
    }

    launch();
  };

  const resetHeroRace = () => {
    setRaceState("idle");
    setWinner(null);
    setLatencies(null);
  };

  // Section 02 sped-up playback (320ms per tick)
  useEffect(() => {
    if (!dialPlaying) return;
    const id = setInterval(() => {
      setElapsedMin((prev) => {
        if (prev >= 45) {
          setDialPlaying(false);
          return 45;
        }
        return prev + 1;
      });
    }, 320);
    return () => clearInterval(id);
  }, [dialPlaying]);

  const minutesLeft = Math.max(0, 45 - elapsedMin);
  const isReleased = elapsedMin >= 45;
  const nextSweepMin =
    elapsedMin === 0 ? 5 : Math.min(45, Math.ceil((elapsedMin + 0.1) / 5) * 5);

  const runFiveMinSweep = () => {
    setDialPlaying(false);
    setElapsedMin((prev) => {
      const next = Math.min(45, Math.floor(prev / 5) * 5 + 5);
      return next;
    });
  };

  const adjustShelter = (id: string, delta: number) => {
    setSelectedShelterId(id);
    setShelters((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, stock: Math.max(0, s.stock + delta) } : s,
      ),
    );
  };

  const activeShelter =
    shelters.find((s) => s.id === selectedShelterId) ?? shelters[0];
  const deficit = Math.max(0, activeShelter.min - activeShelter.stock);
  const snsSubject = `[Blanket Run] ${
    deficit > 0 ? "Shortage" : "Standby"
  } at ${activeShelter.name} — ${activeShelter.match} matched`;
  const snsBody = [
    `Shelter:   ${activeShelter.name} (${activeShelter.zone})`,
    `Stock:     ${activeShelter.stock} blankets (min ${activeShelter.min}${
      deficit > 0 ? `, short by ${deficit}` : ", healthy"
    })`,
    `Volunteer: ${activeShelter.match}`,
    `Remora:    "${activeShelter.checkin}"`,
    `Bundle:    ${activeShelter.bundle} ready for pickup`,
  ].join("\n");

  const currentScenario = SCENARIO_COPY[scenario];

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#0F172A]">
      {/* Sticky Top Bar: Glassmorphism */}
      <header className="sticky top-0 z-40 h-[72px] border-b border-white/60 bg-white/70 shadow-[0_8px_32px_-16px_rgba(15,23,42,0.12)] backdrop-blur-md backdrop-saturate-150">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a
            href="#overview"
            className="font-display whitespace-nowrap shrink-0 text-lg font-extrabold tracking-[-0.03em] text-[#0F172A]"
          >
            Blanket Run
          </a>

          <nav className="hidden items-center gap-7 md:flex">
            {[
              { href: "#overview", label: "Overview" },
              { href: "#aws-pipeline", label: "AWS Pipeline" },
              { href: "#atomic-claim", label: "Atomic Claim" },
              { href: "#lease-timer", label: "Lease Timer" },
              { href: "#shortage-alerts", label: "Shortage Alerts" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="nav-link-line whitespace-nowrap shrink-0 text-sm font-medium text-[#475569] transition-colors hover:text-[#0F172A]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <Link
            href="/dispatch"
            className="btn-cobalt whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-sm font-semibold"
          >
            Open dispatch board
          </Link>
        </div>
      </header>

      {/* Hero (#overview) */}
      <section
        id="overview"
        className="hero-drafting-grid relative overflow-hidden border-b border-[rgba(15,23,42,0.09)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-[520px] w-[520px] rounded-full blur-3xl"
          style={{ background: "rgba(59, 130, 246, 0.14)" }}
        />

        <div className="mx-auto grid min-h-[min(calc(100svh-72px),820px)] max-w-6xl items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:py-12">
          {/* Left 5 columns */}
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#64748B]">
              Team The Astra · WeMakeDevs AWS Winter Hacks 2026
            </p>
            <h1 className="mt-3 text-[clamp(2.55rem,5vw,4.35rem)] font-extrabold leading-[0.98] tracking-[-0.035em] [text-wrap:balance]">
              One bundle.
              <br />
              One lamp.
              <br />
              <span className="text-[#2563EB]">One volunteer.</span>
            </h1>
            <p className="mt-5 max-w-[46ch] text-[16px] leading-relaxed text-[#475569]">
              Volunteers deliver wool blankets and jackets from Delhi collection
              hubs to night shelters. Blanket Run locks each bundle atomically
              in DynamoDB, expires stale 45-minute holds, and dispatches nearby
              drivers via Remora memory and Amazon SNS.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={fireHeroRace}
                disabled={raceState === "racing"}
                className="btn-cobalt whitespace-nowrap shrink-0 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-70"
              >
                {raceState === "racing"
                  ? "Sending simultaneous claims..."
                  : raceState === "settled"
                    ? "Fire another race"
                    : "Fire both claims at once"}
              </button>

              {raceState === "settled" && (
                <button
                  type="button"
                  onClick={resetHeroRace}
                  className="btn-frost whitespace-nowrap shrink-0 rounded-xl px-4 py-2.5 text-sm font-medium"
                >
                  Reset
                </button>
              )}
            </div>

            <p
              aria-live="polite"
              className="mt-4 min-h-[2.5rem] text-xs leading-relaxed text-[#475569]"
            >
              {raceState === "idle" &&
                "Ready: fire two concurrent POST /bundles/101/claim requests to see DynamoDB resolve the race."}
              {raceState === "racing" &&
                "In flight: Harshit and Prasanna are racing to acquire the conditional lock on Bundle #101..."}
              {raceState === "settled" &&
                winner &&
                latencies &&
                `${winner === "harshit" ? "Harshit" : "Prasanna"} won the lock in ${
                  winner === "harshit" ? latencies.h : latencies.p
                }ms (200 OK). ${
                  winner === "harshit" ? "Prasanna" : "Harshit"
                } received 409 Conflict at ${
                  winner === "harshit" ? latencies.p : latencies.h
                }ms.`}
            </p>
          </div>

          {/* Right 7 columns: Unboxed 3D Viewport */}
          <div className="lg:col-span-7">
            <div className="relative">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono-tabular text-xs font-medium text-[#64748B]">
                  #101 · 40 Wool Blankets · Hauz Khas Hub
                </p>

                <div
                  className="inline-flex items-center gap-1 rounded-xl border border-[rgba(15,23,42,0.09)] bg-white p-1 text-xs shadow-sm"
                  role="group"
                  aria-label="3D camera presets"
                >
                  {(
                    [
                      { id: "hero", label: "Hero" },
                      { id: "overhead", label: "Top hub" },
                      { id: "bundle", label: "Bundle" },
                    ] as const
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => setCameraPreset(cam.id)}
                      className={`whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 font-medium transition-colors ${
                        cameraPreset === cam.id
                          ? "bg-[#2563EB] text-white"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              <WinterBeaconScene
                cameraPreset={cameraPreset}
                raceState={raceState}
                winner={winner}
              />
            </div>

            {/* Bottom bar below canvas */}
            <div className="mt-3 grid divide-y divide-[rgba(15,23,42,0.09)] rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F172A]">Harshit</p>
                  <p className="truncate text-[#64748B]">
                    Hatchback Car · South Delhi
                  </p>
                </div>
                <span
                  className={`font-mono-tabular whitespace-nowrap shrink-0 font-semibold ${
                    raceState === "settled"
                      ? winner === "harshit"
                        ? "text-[#2563EB]"
                        : "text-[#BE123C]"
                      : "text-[#64748B]"
                  }`}
                >
                  {raceState === "settled" && latencies
                    ? `${winner === "harshit" ? "200 OK" : "409 Conflict"} · ${latencies.h}ms`
                    : raceState === "racing"
                      ? "Racing..."
                      : "Idle"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                <div className="min-w-0">
                  <p className="font-semibold text-[#0F172A]">Prasanna</p>
                  <p className="truncate text-[#64748B]">SUV · Central Delhi</p>
                </div>
                <span
                  className={`font-mono-tabular whitespace-nowrap shrink-0 font-semibold ${
                    raceState === "settled"
                      ? winner === "prasanna"
                        ? "text-[#2563EB]"
                        : "text-[#BE123C]"
                      : "text-[#64748B]"
                  }`}
                >
                  {raceState === "settled" && latencies
                    ? `${winner === "prasanna" ? "200 OK" : "409 Conflict"} · ${latencies.p}ms`
                    : raceState === "racing"
                      ? "Racing..."
                      : "Idle"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* System Spec Strip */}
        <div className="border-t border-[rgba(15,23,42,0.09)] bg-white/80">
          <div className="mx-auto grid max-w-6xl divide-y divide-[rgba(15,23,42,0.09)] px-4 sm:grid-cols-2 sm:divide-x sm:divide-y-0 sm:px-6 lg:grid-cols-4">
            {[
              {
                val: "1 write",
                desc: "Atomic DynamoDB conditional lock per bundle",
              },
              {
                val: "45 min",
                desc: "Server-timed volunteer pickup lease window",
              },
              {
                val: "5 min",
                desc: "EventBridge sweep interval for stale claims",
              },
              {
                val: "SNS",
                desc: "Targeted volunteer dispatch via Remora memory",
              },
            ].map((spec) => (
              <div key={spec.val} className="py-4 sm:px-5 first:sm:pl-0">
                <p className="font-mono-tabular text-sm font-semibold text-[#0F172A]">
                  {spec.val}
                </p>
                <p className="mt-0.5 text-xs text-[#64748B]">{spec.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Section 01: Inside the AWS Pipeline */}
      <BackendFlowSection />

      {/* Section 02: Atomic Bundle Locking */}
      <section
        id="atomic-claim"
        className="border-b border-[rgba(15,23,42,0.09)] bg-[#eaf0f7]/70 py-16 sm:py-20"
      >
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <p className="font-mono-tabular text-xs font-semibold text-[#2563EB]">
              02. Atomic Bundle Locking
            </p>
            <h2 className="mt-2 text-[clamp(2rem,3.6vw,3.1rem)] font-bold leading-[1.06] tracking-[-0.03em] [text-wrap:balance]">
              Two drivers click at once. Only one drives out.
            </h2>
            <p className="mt-4 max-w-[48ch] text-[15px] leading-relaxed text-[#475569]">
              {currentScenario.description}
            </p>

            <div
              className="mt-6 inline-flex flex-wrap gap-1 rounded-xl border border-[rgba(15,23,42,0.09)] bg-white p-1"
              role="group"
              aria-label="Atomic claim scenarios"
            >
              {(
                [
                  { id: "race", label: "Same-instant race" },
                  { id: "claimed", label: "Already claimed" },
                  { id: "expired", label: "After lease expiry" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setScenario(tab.id);
                    setReplayKey((k) => k + 1);
                  }}
                  className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    scenario === tab.id
                      ? "bg-[#2563EB] text-white"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <TiltCard className="rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white p-6 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  DynamoDB ConditionExpression
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReplayKey((k) => k + 1)}
                    className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Replay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(
                        "attribute_not_exists(claimedBy) AND #status = :available",
                      );
                      setCopiedCondition(true);
                      setTimeout(() => setCopiedCondition(false), 1800);
                    }}
                    className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium"
                  >
                    {copiedCondition ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                        <span className="text-[#0D9488]">OK</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="mt-3 rounded-xl bg-[#F8FAFC] p-3.5">
                <code className="font-mono-tabular block text-xs text-[#0F172A]">
                  attribute_not_exists(claimedBy) AND #status = :available
                </code>
                <p className="font-mono-tabular mt-1.5 text-[11px] text-[#64748B]">
                  {currentScenario.initialRow}
                </p>
              </div>

              <div
                key={`${scenario}-${replayKey}`}
                className="mt-4 grid divide-y divide-[rgba(15,23,42,0.09)] overflow-hidden rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] sm:grid-cols-2 sm:divide-x sm:divide-y-0"
              >
                {[currentScenario.left, currentScenario.right].map((card) => (
                  <div key={card.title} className="arrival-rise p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#0F172A]">
                        {card.title}
                      </span>
                      <span
                        className={`font-mono-tabular text-xs font-semibold ${
                          card.ok ? "text-[#2563EB]" : "text-[#BE123C]"
                        }`}
                      >
                        {card.code}
                      </span>
                    </div>

                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className={`race-bar h-full rounded-full ${
                          card.ok ? "bg-[#2563EB]" : "bg-[#E11D48]"
                        }`}
                        style={{
                          width: `${Math.min(100, card.ms * 3.8)}%`,
                        }}
                      />
                    </div>

                    <p className="mt-2 text-xs text-[#475569]">{card.note}</p>
                    <p className="font-mono-tabular mt-1 text-[11px] text-[#64748B]">
                      {card.ms}ms
                    </p>
                  </div>
                ))}
              </div>
            </TiltCard>
          </div>
        </div>
      </section>

      {/* Section 02: Server-Timed Lease Expiry */}
      <section
        id="lease-timer"
        className="border-b border-[rgba(15,23,42,0.09)] bg-[#F4F7FB] py-16 sm:py-20"
      >
        <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            <TiltCard className="rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white p-6 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
              <div className="flex flex-col items-center">
                {/* 45-Tick Circular SVG Dial */}
                <div className="relative h-64 w-64">
                  <svg
                    viewBox="0 0 240 240"
                    className="h-full w-full"
                    role="img"
                    aria-label={`45-minute lease dial, ${minutesLeft} minutes remaining`}
                  >
                    {/* 9 outer EventBridge 5-minute sweep dots */}
                    {Array.from({ length: 9 }, (_, i) => {
                      const sweepMin = (i + 1) * 5;
                      const ang = ((sweepMin / 45) * 360 - 90) * (Math.PI / 180);
                      const cx = 120 + Math.cos(ang) * 106;
                      const cy = 120 + Math.sin(ang) * 106;
                      const passed = elapsedMin >= sweepMin;
                      return (
                        <circle
                          key={sweepMin}
                          cx={cx}
                          cy={cy}
                          r={3.5}
                          fill={passed ? "#0D9488" : "rgba(15,23,42,0.14)"}
                        />
                      );
                    })}

                    {/* 45 clickable 1-minute ticks */}
                    {Array.from({ length: 45 }, (_, m) => {
                      const ang = ((m / 45) * 360 - 90) * (Math.PI / 180);
                      const isMajor = m % 5 === 0;
                      const rIn = isMajor ? 78 : 84;
                      const rOut = 94;
                      const x1 = 120 + Math.cos(ang) * rIn;
                      const y1 = 120 + Math.sin(ang) * rIn;
                      const x2 = 120 + Math.cos(ang) * rOut;
                      const y2 = 120 + Math.sin(ang) * rOut;
                      const passed = m <= elapsedMin;
                      return (
                        <line
                          key={m}
                          x1={x1}
                          y1={y1}
                          x2={x2}
                          y2={y2}
                          stroke={
                            passed
                              ? isReleased
                                ? "#0D9488"
                                : "#2563EB"
                              : "rgba(15,23,42,0.16)"
                          }
                          strokeWidth={isMajor ? 2.6 : 1.5}
                          strokeLinecap="round"
                          className="cursor-pointer"
                          onClick={() => {
                            setDialPlaying(false);
                            setElapsedMin(m);
                          }}
                        />
                      );
                    })}
                  </svg>

                  {/* Center Tabular Readout */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span
                      className={`text-xs font-semibold ${
                        isReleased ? "text-[#0D9488]" : "text-[#2563EB]"
                      }`}
                    >
                      {isReleased ? "Released" : "Claimed"}
                    </span>
                    <span className="font-mono-tabular mt-0.5 text-5xl font-bold tracking-tight text-[#0F172A]">
                      {String(minutesLeft).padStart(2, "0")}
                    </span>
                    <span className="mt-1 text-xs text-[#64748B]">
                      {isReleased ? "Back to Available" : "minutes left"}
                    </span>
                  </div>
                </div>

                {/* Range Slider */}
                <input
                  aria-label="Elapsed lease minutes"
                  type="range"
                  min={0}
                  max={45}
                  value={elapsedMin}
                  onChange={(e) => {
                    setDialPlaying(false);
                    setElapsedMin(Number(e.target.value));
                  }}
                  className="mt-4 h-1.5 w-full cursor-pointer accent-[#2563EB]"
                />

                {/* Controls */}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDialPlaying((p) => !p)}
                    className="btn-cobalt inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold"
                  >
                    {dialPlaying ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        Pause countdown
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        Play sped-up
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={runFiveMinSweep}
                    className="btn-frost whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold"
                  >
                    Run 5-min sweep
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDialPlaying(false);
                      setElapsedMin(0);
                    }}
                    className="btn-frost whitespace-nowrap shrink-0 rounded-xl px-3 py-2 text-xs font-medium"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </TiltCard>
          </div>

          <div className="lg:col-span-6">
            <p className="font-mono-tabular text-xs font-semibold text-[#2563EB]">
              03. Server-Timed Lease Expiry
            </p>
            <h2 className="mt-2 text-[clamp(2rem,3.6vw,3.1rem)] font-bold leading-[1.06] tracking-[-0.03em] [text-wrap:balance]">
              Abandoned pickups return to the pool automatically.
            </h2>
            <p className="mt-4 max-w-[52ch] text-[15px] leading-relaxed text-[#475569]">
              Every lock stores a server-computed{" "}
              <code className="font-mono-tabular rounded bg-white px-1.5 py-0.5 text-xs text-[#0F172A]">
                claimExpiresAt
              </code>{" "}
              timestamp. Every 5 minutes, EventBridge runs a conditional sweep
              that resets expired locks to AVAILABLE without touching confirmed
              pickups.
            </p>

            <dl className="mt-8 grid grid-cols-3 gap-4 border-t border-[rgba(15,23,42,0.09)] pt-6">
              <div>
                <dt className="text-xs text-[#64748B]">Lease status</dt>
                <dd
                  className={`mt-1 text-sm font-semibold ${
                    isReleased ? "text-[#0D9488]" : "text-[#2563EB]"
                  }`}
                >
                  {isReleased ? "Available" : "Locked"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Next sweep</dt>
                <dd className="font-mono-tabular mt-1 text-sm font-semibold text-[#0F172A]">
                  {isReleased ? "Complete" : `At ${nextSweepMin}m`}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B]">Sweep cadence</dt>
                <dd className="font-mono-tabular mt-1 text-sm font-semibold text-[#0F172A]">
                  Every 5m
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Section 03: Shortage Detection & Remora Dispatch */}
      <section
        id="shortage-alerts"
        className="border-b border-[rgba(15,23,42,0.09)] bg-[#eaf0f7]/70 py-16 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="font-mono-tabular text-xs font-semibold text-[#2563EB]">
              04. Shortage Detection &amp; Remora Dispatch
            </p>
            <h2 className="mt-2 text-[clamp(2rem,3.6vw,3.1rem)] font-bold leading-[1.06] tracking-[-0.03em] [text-wrap:balance]">
              When a shelter runs low, the right driver gets alerted.
            </h2>
            <p className="mt-3 max-w-[56ch] text-[15px] leading-relaxed text-[#475569]">
              Adjust any shelter&apos;s blanket count below its minimum
              threshold to preview the Remora volunteer match and Amazon SNS
              alert payload.
            </p>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            {/* Left 6 columns: Interactive Shelter List */}
            <div className="divide-y divide-[rgba(15,23,42,0.09)] overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)] lg:col-span-6">
              {shelters.map((s) => {
                const isShort = s.stock < s.min;
                const selected = s.id === activeShelter.id;
                const pct = Math.min(100, Math.round((s.stock / 30) * 100));

                return (
                  <div
                    key={s.id}
                    onClick={() => setSelectedShelterId(s.id)}
                    className={`cursor-pointer p-5 transition-colors ${
                      selected ? "bg-[#EFF6FF]/65" : "hover:bg-[#F8FAFC]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[#0F172A]">
                          {s.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#64748B]">
                          {s.zone} ·{" "}
                          <span
                            className={
                              isShort
                                ? "font-semibold text-[#BE123C]"
                                : "font-medium text-[#0D9488]"
                            }
                          >
                            {isShort
                              ? `Short by ${s.min - s.stock}`
                              : "Healthy"}
                          </span>{" "}
                          · Match: {s.match} ({s.bundle})
                        </p>
                      </div>

                      <div
                        className="flex items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => adjustShelter(s.id, -2)}
                          aria-label={`Decrease ${s.name} blankets by 2`}
                          className="btn-frost rounded-lg p-1.5"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="font-mono-tabular w-14 text-center text-xs font-semibold text-[#0F172A]">
                          {s.stock}/{s.min}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustShelter(s.id, 2)}
                          aria-label={`Increase ${s.name} blankets by 2`}
                          className="btn-frost rounded-lg p-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#EAF0F7]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isShort ? "bg-[#E11D48]" : "bg-[#0D9488]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right 6 columns: Live SNS Alert Payload */}
            <div className="lg:col-span-6">
              <TiltCard className="flex h-full flex-col justify-between rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white p-6 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#0F172A]">
                      Amazon SNS Alert Payload
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          `${snsSubject}\n\n${snsBody}`,
                        );
                        setCopiedAlert(true);
                        setTimeout(() => setCopiedAlert(false), 1800);
                      }}
                      className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium"
                    >
                      {copiedAlert ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#0D9488]" />
                          <span className="text-[#0D9488]">OK</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy alert
                        </>
                      )}
                    </button>
                  </div>

                  <p className="mt-4 text-sm font-semibold text-[#0F172A]">
                    {snsSubject}
                  </p>

                  <pre className="font-mono-tabular mt-3 overflow-x-auto rounded-xl bg-[#F8FAFC] p-4 text-xs leading-relaxed text-[#0F172A]">
                    {snsBody}
                  </pre>
                </div>

                <p className="mt-4 text-xs text-[#64748B]">
                  {deficit > 0
                    ? `Threshold crossed: SNS publishes to blanket-run-alerts naming ${activeShelter.match}.`
                    : "Lower stock below minimum on the left to trigger the shortage alert state."}
                </p>
              </TiltCard>
            </div>
          </div>
        </div>
      </section>

      {/* Closing Band */}
      <section className="bg-[#F4F7FB] py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
          <h2 className="mx-auto max-w-3xl text-[clamp(2rem,4vw,3.35rem)] font-extrabold leading-[1.04] tracking-[-0.03em] [text-wrap:balance]">
            Claim a bundle. Let a lease run out. Trigger a shortage.
          </h2>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dispatch"
              className="btn-cobalt whitespace-nowrap shrink-0 rounded-xl px-5 py-3 text-sm font-semibold"
            >
              Open dispatch board
            </Link>
            <a
              href="https://main.dp221kandjuwk.amplifyapp.com/dispatch/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-5 py-3 text-sm font-semibold"
            >
              Live AWS app
              <ArrowUpRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[rgba(15,23,42,0.09)] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-[#64748B] sm:flex-row sm:px-6">
          <span className="font-display font-bold text-[#0F172A]">
            Blanket Run
          </span>
          <span>Team The Astra · Prasanna &amp; Harshit</span>
          <span>WeMakeDevs AWS Winter Hacks 2026</span>
        </div>
      </footer>
    </div>
  );
}
