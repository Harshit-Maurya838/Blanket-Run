"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

/* -------------------------------------------------------------------------- */
/* Scroll-reveal wrapper                                                       */
/* -------------------------------------------------------------------------- */
export function RevealSection({
  id,
  className = "",
  children,
}: {
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setVisible(true), 0);
      return () => clearTimeout(t);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      id={id}
      data-visible={visible ? "true" : "false"}
      className={`reveal-section ${className}`}
    >
      {children}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Interactive 1: Live 2-Tab Claim Race Sandbox                                */
/* -------------------------------------------------------------------------- */
type RacePhase = "idle" | "racing" | "resolved";

export function LiveRaceSandbox() {
  const [phase, setPhase] = useState<RacePhase>("idle");
  const [winner, setWinner] = useState<"harshit" | "prasanna">("harshit");

  const runRace = () => {
    if (phase === "racing") return;
    setPhase("racing");
    const nextWinner = winner === "harshit" ? "prasanna" : "harshit";
    setTimeout(() => {
      setWinner(nextWinner);
      setPhase("resolved");
    }, 420);
  };

  const reset = () => setPhase("idle");

  const rows = [
    {
      id: "harshit" as const,
      name: "Harshit",
      tab: "Tab 1",
      vehicle: "Hatchback Car",
      latency: "38ms",
    },
    {
      id: "prasanna" as const,
      name: "Prasanna",
      tab: "Tab 2",
      vehicle: "SUV",
      latency: "44ms",
    },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-[#e2e2da] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2e2da] bg-[#efefe9]/70 px-5 py-3.5">
        <div>
          <p className="text-sm font-semibold text-[#171714]">
            Interactive claim race: Bundle #101 (40 Wool Blankets)
          </p>
          <p className="text-xs text-[#5c5c54]">
            Click to fire two concurrent{" "}
            <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px]">
              POST /bundles/101/claim
            </code>{" "}
            requests into DynamoDB.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {phase === "resolved" && (
            <button
              type="button"
              onClick={reset}
              className="btn-tactile rounded-lg border border-[#e2e2da] bg-white px-3 py-1.5 text-xs font-medium text-[#5c5c54] hover:border-[#c8c8be] hover:text-[#171714]"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={runRace}
            disabled={phase === "racing"}
            className="btn-tactile rounded-lg bg-[#d9480f] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#b83b0a] disabled:opacity-60"
          >
            {phase === "racing"
              ? "Racing DynamoDB..."
              : phase === "resolved"
                ? "Race again"
                : "Fire 2 parallel claims"}
          </button>
        </div>
      </div>

      <div className="grid gap-4 p-5 sm:grid-cols-2">
        {rows.map((r) => {
          const isWinner = phase === "resolved" && winner === r.id;
          const isLoser = phase === "resolved" && winner !== r.id;

          return (
            <div
              key={r.id}
              className={`rounded-xl border p-4 transition-all duration-200 ${
                isWinner
                  ? "border-[#bfe0ce] bg-[#eaf5ef]"
                  : isLoser
                    ? "border-[#f3b7c2] bg-[#fff1f3]"
                    : "border-[#e2e2da] bg-[#f6f6f3]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] text-[#5c5c54]">
                    {r.tab}
                  </span>
                  <p className="text-sm font-semibold text-[#171714]">
                    {r.name}{" "}
                    <span className="font-normal text-[#5c5c54]">
                      ({r.vehicle})
                    </span>
                  </p>
                </div>

                {phase === "idle" && (
                  <span className="rounded-md border border-[#e2e2da] bg-white px-2 py-0.5 font-mono text-[11px] text-[#5c5c54]">
                    Ready
                  </span>
                )}
                {phase === "racing" && (
                  <span className="rounded-md border border-[#f4d4a6] bg-[#fef3e2] px-2 py-0.5 font-mono text-[11px] text-[#8a3c06]">
                    In flight
                  </span>
                )}
                {isWinner && (
                  <span className="rounded-md bg-[#1b6b45] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    200 OK
                  </span>
                )}
                {isLoser && (
                  <span className="rounded-md bg-[#be123c] px-2 py-0.5 font-mono text-[11px] font-semibold text-white">
                    409 Conflict
                  </span>
                )}
              </div>

              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
                {phase === "racing" && (
                  <div className="race-bar h-full w-full rounded-full bg-[#d9480f]" />
                )}
                {isWinner && (
                  <div className="h-full w-full rounded-full bg-[#1b6b45]" />
                )}
                {isLoser && (
                  <div className="h-full w-3/4 rounded-full bg-[#be123c]" />
                )}
              </div>

              <p className="mt-2.5 text-xs text-[#5c5c54]">
                {phase === "idle" && "Waiting to send UpdateItem..."}
                {phase === "racing" &&
                  "Checking ConditionExpression: #status = :available"}
                {isWinner &&
                  `Locked Bundle #101 for 45 minutes (${r.latency}).`}
                {isLoser &&
                  `ConditionalCheckFailedException (${r.latency}). Blocked duplicate pickup.`}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Interactive 2: Delhi Shelter & Shortage Dispatch Explorer                  */
/* -------------------------------------------------------------------------- */
interface ShelterPreview {
  id: string;
  name: string;
  zone: string;
  stock: number;
  threshold: number;
  hub: string;
  matchedVolunteer: string;
  vehicle: string;
  checkinNote: string;
}

const SHELTERS: ShelterPreview[] = [
  {
    id: "s1",
    name: "AIIMS Night Shelter",
    zone: "South Delhi",
    stock: 18,
    threshold: 15,
    hub: "Hauz Khas Collection Hub (#101 · 40 Wool Blankets)",
    matchedVolunteer: "Harshit",
    vehicle: "Hatchback Car",
    checkinNote: "Got a car today, covering South Delhi after 7 PM",
  },
  {
    id: "s2",
    name: "Yamuna Pushta Rain Basera",
    zone: "Central Delhi",
    stock: 24,
    threshold: 20,
    hub: "Connaught Place Dropoff (#103 · 30 Kids Kits)",
    matchedVolunteer: "Prasanna",
    vehicle: "SUV",
    checkinNote: "Driving SUV through Central Delhi until midnight",
  },
  {
    id: "s3",
    name: "Kashmere Gate Shelter #4",
    zone: "North Delhi",
    stock: 22,
    threshold: 15,
    hub: "Kashmere Gate Depot (#104 · 50 Thermal Blankets)",
    matchedVolunteer: "Ananya",
    vehicle: "Scooter",
    checkinNote: "Near North Campus & Kashmere Gate tonight",
  },
  {
    id: "s4",
    name: "Anand Vihar Transit Shelter",
    zone: "East Delhi",
    stock: 16,
    threshold: 12,
    hub: "Mayur Vihar Phase 1 Hub (#105 · 20 Heavy Quilts)",
    matchedVolunteer: "Prasanna",
    vehicle: "SUV",
    checkinNote: "Can cross Yamuna to East Delhi for urgent drops",
  },
];

export function ShelterDispatchExplorer() {
  const [selectedId, setSelectedId] = useState<string>("s1");
  const [shortageIds, setShortageIds] = useState<Record<string, boolean>>({});

  const active = SHELTERS.find((s) => s.id === selectedId) ?? SHELTERS[0];
  const isShortage = Boolean(shortageIds[active.id]);
  const displayStock = isShortage
    ? Math.max(3, active.threshold - 9)
    : active.stock;
  const barPct = Math.min(100, Math.round((displayStock / 30) * 100));

  const toggleShortage = (id: string) => {
    setSelectedId(id);
    setShortageIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Clickable Shelter List */}
      <div className="overflow-hidden rounded-xl border border-[#e2e2da] bg-white lg:col-span-7">
        <div className="border-b border-[#e2e2da] bg-[#efefe9]/70 px-4 py-2.5 text-xs font-medium text-[#5c5c54]">
          Select a Delhi shelter or simulate a mid-route shortage
        </div>
        <div className="divide-y divide-[#e2e2da]">
          {SHELTERS.map((s) => {
            const selected = s.id === active.id;
            const low = Boolean(shortageIds[s.id]);
            const cur = low ? Math.max(3, s.threshold - 9) : s.stock;

            return (
              <div
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                className={`flex cursor-pointer flex-col justify-between gap-3 px-4 py-3.5 transition-colors duration-150 sm:flex-row sm:items-center ${
                  selected ? "bg-[#f6f6f3]" : "hover:bg-[#f6f6f3]/60"
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[#171714]">
                      {s.name}
                    </span>
                    <span className="rounded-full border border-[#e2e2da] bg-white px-2 py-0.5 text-[11px] text-[#5c5c54]">
                      {s.zone}
                    </span>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#5c5c54]">
                    Blankets:{" "}
                    <strong
                      className={low ? "text-[#be123c]" : "text-[#145335]"}
                    >
                      {cur}
                    </strong>{" "}
                    / {s.threshold} min
                  </p>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleShortage(s.id);
                  }}
                  className={`btn-tactile shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    low
                      ? "bg-[#1b6b45] text-white hover:bg-[#145335]"
                      : "border border-[#f3b7c2] bg-[#fff1f3] text-[#881337] hover:bg-[#ffe4e8]"
                  }`}
                >
                  {low ? "Restock" : "Simulate shortage"}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Right: Live Remora + SNS Output Card */}
      <div className="flex flex-col justify-between rounded-xl border border-[#e2e2da] bg-white p-5 lg:col-span-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#171714]">
              {active.name}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                isShortage
                  ? "border-[#f3b7c2] bg-[#fff1f3] text-[#881337]"
                  : "border-[#bfe0ce] bg-[#eaf5ef] text-[#145335]"
              }`}
            >
              {isShortage ? "Shortage triggered" : "Above threshold"}
            </span>
          </div>

          <div className="mt-4">
            <div className="flex justify-between text-xs text-[#5c5c54]">
              <span>Blanket stock level</span>
              <span className="font-mono tabular-nums">
                {displayStock} / {active.threshold} threshold
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#efefe9]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isShortage ? "bg-[#be123c]" : "bg-[#1b6b45]"
                }`}
                style={{ width: `${barPct}%` }}
              />
            </div>
          </div>

          <div className="mt-5 rounded-lg border border-[#e2e2da] bg-[#f6f6f3] p-3.5 text-xs">
            <p className="font-mono text-[11px] font-medium text-[#5c5c54]">
              {isShortage
                ? "SNS + Remora dispatch payload"
                : "Standby Remora match"}
            </p>
            <p className="mt-1.5 text-[#171714]">
              Matched{" "}
              <strong className="font-semibold">
                {active.matchedVolunteer}
              </strong>{" "}
              ({active.vehicle})
            </p>
            <p className="mt-1 text-[#5c5c54]">
              Check-in memory: &ldquo;{active.checkinNote}&rdquo;
            </p>
            <p className="mt-1 text-[#5c5c54]">Nearest pickup: {active.hub}</p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-[#e2e2da] pt-4">
          <span className="text-xs text-[#5c5c54]">
            Try it with real DynamoDB state
          </span>
          <Link
            href="/dispatch"
            className="btn-tactile rounded-lg bg-[#171714] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2c2c26]"
          >
            Open /dispatch
          </Link>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Interactive 3: Clickable Serverless Architecture Inspector                 */
/* -------------------------------------------------------------------------- */
const ARCH_STEPS = [
  {
    id: "apigw",
    layer: "API Gateway",
    title: "HTTP API v2 (10 routes + CORS)",
    detail:
      "Routes GET /bundles, POST /bundles/{id}/claim, POST /shelters/{id}/stock, POST /checkins, POST /ask, POST /admin/sweep, and POST /admin/reset directly to Node.js 22 Lambdas.",
    snippet: `POST /bundles/101/claim
Body: { "volunteerId": "harshit" }`,
  },
  {
    id: "dynamodb",
    layer: "DynamoDB",
    title: "Single-table atomic locking (BlanketRun)",
    detail:
      "Stores Bundles, Shelters, and Volunteers under PK/SK keys. Conditional UpdateItem guarantees only one volunteer can lock an AVAILABLE bundle.",
    snippet: `ConditionExpression:
  "attribute_exists(PK) AND attribute_not_exists(claimedBy) AND #status = :available"`,
  },
  {
    id: "eventbridge",
    layer: "EventBridge",
    title: "5-minute conditional lease sweep",
    detail:
      "Runs sweep-expired-claims on rate(5 minutes) to reset expired LOCKED bundles back to AVAILABLE—never overwriting confirmed pickups.",
    snippet: `ConditionExpression:
  "#status = :locked AND claimExpiresAt < :now"`,
  },
  {
    id: "remora",
    layer: "Remora + SNS",
    title: "Memory-backed shortage alerts",
    detail:
      "Ingests free-text check-ins per vol_<id>. On threshold crossing, queries volunteer context in parallel and publishes a personalized Amazon SNS alert.",
    snippet: `await remora.context({
  userId: "vol_harshit",
  query: "Volunteers near South Delhi with car"
});`,
  },
];

export function ArchitectureInspector() {
  const [activeId, setActiveId] = useState("dynamodb");
  const current =
    ARCH_STEPS.find((s) => s.id === activeId) ?? ARCH_STEPS[0];

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="flex flex-wrap gap-2 lg:col-span-5 lg:flex-col">
        {ARCH_STEPS.map((step) => {
          const active = step.id === current.id;
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => setActiveId(step.id)}
              className={`btn-tactile flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-colors ${
                active
                  ? "border-[#171714] bg-[#171714] text-white"
                  : "border-[#e2e2da] bg-white text-[#171714] hover:border-[#c8c8be]"
              }`}
            >
              <div>
                <p
                  className={`font-mono text-[11px] ${
                    active ? "text-white/75" : "text-[#5c5c54]"
                  }`}
                >
                  {step.layer}
                </p>
                <p className="mt-0.5 text-sm font-semibold">{step.title}</p>
              </div>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col justify-between rounded-2xl border border-[#e2e2da] bg-white p-6 lg:col-span-7">
        <div>
          <span className="rounded-md border border-[#e2e2da] bg-[#efefe9] px-2 py-0.5 font-mono text-xs text-[#5c5c54]">
            {current.layer}
          </span>
          <h3 className="mt-3 text-lg font-semibold text-[#171714]">
            {current.title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#5c5c54]">
            {current.detail}
          </p>
        </div>

        <pre className="mt-5 overflow-x-auto rounded-xl border border-[#e2e2da] bg-[#f6f6f3] p-4 font-mono text-xs leading-relaxed text-[#171714]">
          {current.snippet}
        </pre>
      </div>
    </div>
  );
}
