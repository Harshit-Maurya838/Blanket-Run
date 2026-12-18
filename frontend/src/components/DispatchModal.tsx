"use client";

import { useState } from "react";
import { X, ArrowUpRight, Minus, Plus } from "lucide-react";

interface DispatchModalProps {
  open: boolean;
  onClose: () => void;
}

type ModalTab = "bundles" | "shelters" | "log";
type Actor = "Harshit" | "Prasanna";

interface ModalBundle {
  id: string;
  items: string;
  hub: string;
  zone: string;
  status: "AVAILABLE" | "LOCKED" | "PICKED_UP";
  claimedBy?: Actor;
}

interface ModalShelter {
  id: string;
  name: string;
  zone: string;
  stock: number;
  min: number;
  match: Actor;
  bundle: string;
}

interface LogEntry {
  id: number;
  time: string;
  code: string;
  tone: "cobalt" | "teal" | "rose";
  message: string;
}

const INITIAL_BUNDLES: ModalBundle[] = [
  {
    id: "101",
    items: "40 Wool Blankets",
    hub: "Hauz Khas Collection Hub",
    zone: "South Delhi",
    status: "AVAILABLE",
  },
  {
    id: "102",
    items: "25 Puffer Jackets",
    hub: "Saket Community Center",
    zone: "South Delhi",
    status: "AVAILABLE",
  },
  {
    id: "103",
    items: "30 Kids Winter Kits",
    hub: "Connaught Place Dropoff",
    zone: "Central Delhi",
    status: "LOCKED",
    claimedBy: "Prasanna",
  },
  {
    id: "104",
    items: "50 Thermal Blankets",
    hub: "Kashmere Gate Depot",
    zone: "North Delhi",
    status: "AVAILABLE",
  },
];

const INITIAL_SHELTERS: ModalShelter[] = [
  {
    id: "s1",
    name: "AIIMS Night Shelter",
    zone: "South Delhi",
    stock: 18,
    min: 15,
    match: "Harshit",
    bundle: "#101",
  },
  {
    id: "s2",
    name: "Yamuna Pushta Rain Basera",
    zone: "Central Delhi",
    stock: 14,
    min: 20,
    match: "Prasanna",
    bundle: "#103",
  },
  {
    id: "s3",
    name: "Kashmere Gate Shelter #4",
    zone: "North Delhi",
    stock: 22,
    min: 15,
    match: "Prasanna",
    bundle: "#104",
  },
  {
    id: "s4",
    name: "Anand Vihar Transit Shelter",
    zone: "East Delhi",
    stock: 16,
    min: 12,
    match: "Harshit",
    bundle: "#103",
  },
];

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function DispatchModal({ open, onClose }: DispatchModalProps) {
  const [tab, setTab] = useState<ModalTab>("bundles");
  const [actor, setActor] = useState<Actor>("Harshit");
  const [bundles, setBundles] = useState<ModalBundle[]>(INITIAL_BUNDLES);
  const [shelters, setShelters] = useState<ModalShelter[]>(INITIAL_SHELTERS);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  if (!open) return null;

  const pushLog = (
    code: string,
    tone: LogEntry["tone"],
    message: string,
  ) => {
    setLogs((prev) => [
      { id: Date.now() + prev.length, time: nowStamp(), code, tone, message },
      ...prev,
    ]);
  };

  const handleClaim = (id: string) => {
    const target = bundles.find((b) => b.id === id);
    if (!target) return;
    if (target.status !== "AVAILABLE") {
      pushLog(
        "409 Conflict",
        "rose",
        `${actor} tried to claim #${id}, but ${target.claimedBy ?? "another volunteer"} holds the DynamoDB lock.`,
      );
      return;
    }
    setBundles((prev) =>
      prev.map((b) =>
        b.id === id ? { ...b, status: "LOCKED", claimedBy: actor } : b,
      ),
    );
    pushLog(
      "200 OK",
      "cobalt",
      `${actor} locked #${id} (${target.items}) with a 45m server lease.`,
    );
  };

  const handleCompetingClaim = (id: string) => {
    const target = bundles.find((b) => b.id === id);
    if (!target) return;
    const rival: Actor = target.claimedBy === "Harshit" ? "Prasanna" : "Harshit";
    pushLog(
      "409 Conflict",
      "rose",
      `Competing claim by ${rival} on #${id} rejected by ConditionalCheckFailedException.`,
    );
  };

  const handleConfirm = (id: string) => {
    setBundles((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status: "PICKED_UP" } : b)),
    );
    pushLog(
      "200 OK",
      "teal",
      `${actor} confirmed pickup for #${id}; bundle marked PICKED_UP.`,
    );
  };

  const handleExpireLeases = () => {
    const locked = bundles.filter((b) => b.status === "LOCKED");
    if (locked.length === 0) {
      pushLog(
        "Sweep",
        "teal",
        "EventBridge 5-min sweep ran: 0 expired locks found.",
      );
      return;
    }
    setBundles((prev) =>
      prev.map((b) =>
        b.status === "LOCKED"
          ? { ...b, status: "AVAILABLE", claimedBy: undefined }
          : b,
      ),
    );
    pushLog(
      "Sweep",
      "teal",
      `EventBridge sweep released ${locked.map((b) => `#${b.id}`).join(", ")} back to AVAILABLE.`,
    );
  };

  const adjustShelter = (id: string, delta: number) => {
    setShelters((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const next = Math.max(0, s.stock + delta);
        if (s.stock >= s.min && next < s.min) {
          pushLog(
            "SNS Alert",
            "rose",
            `${s.name} crossed below min (${next}/${s.min}). Remora matched ${s.match} for bundle ${s.bundle}.`,
          );
        } else {
          pushLog(
            "Stock",
            next < s.min ? "rose" : "teal",
            `${s.name} blankets updated to ${next} (min ${s.min}).`,
          );
        }
        return { ...s, stock: next };
      }),
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Interactive Dispatch Board"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)]">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-6 py-4">
          <div>
            <h3 className="text-lg font-bold tracking-[-0.02em] text-[#0F172A]">
              Dispatch Board Sandbox
            </h3>
            <p className="text-xs text-[#64748B]">
              Delhi Winter Relief · Atomic DynamoDB Locks &amp; SNS Alerts
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-lg border border-[rgba(15,23,42,0.09)] bg-white p-0.5 text-xs">
              <span className="px-2 text-[#64748B]">Acting as:</span>
              {(["Harshit", "Prasanna"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setActor(name)}
                  className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 font-medium transition-colors ${
                    actor === name
                      ? "bg-[#2563EB] text-white"
                      : "text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close dispatch board"
              className="btn-frost rounded-lg p-1.5 text-[#475569]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-[rgba(15,23,42,0.09)] px-6 pt-3">
          {(
            [
              { id: "bundles", label: "Bundles" },
              { id: "shelters", label: "Shelters" },
              { id: "log", label: `Dispatch log (${logs.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap shrink-0 border-b-2 px-3 pb-2.5 text-sm font-medium transition-colors ${
                tab === t.id
                  ? "border-[#2563EB] text-[#0F172A]"
                  : "border-transparent text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === "bundles" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[#475569]">
                  Claim an open bundle (`200 OK`) or test a competing claim on a
                  locked bundle (`409 Conflict`).
                </p>
                <button
                  type="button"
                  onClick={handleExpireLeases}
                  className="btn-frost whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold"
                >
                  Expire claimed leases
                </button>
              </div>

              <div className="divide-y divide-[rgba(15,23,42,0.09)] rounded-xl border border-[rgba(15,23,42,0.09)]">
                {bundles.map((b) => (
                  <div
                    key={b.id}
                    className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                        <span className="font-mono-tabular text-[#2563EB]">
                          #{b.id}
                        </span>
                        <span>{b.items}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {b.hub} · {b.zone} ·{" "}
                        <span
                          className={
                            b.status === "AVAILABLE"
                              ? "font-medium text-[#0D9488]"
                              : b.status === "LOCKED"
                                ? "font-medium text-[#2563EB]"
                                : "font-medium text-[#0F172A]"
                          }
                        >
                          {b.status === "AVAILABLE"
                            ? "Available"
                            : b.status === "LOCKED"
                              ? `Locked by ${b.claimedBy}`
                              : `Picked up by ${b.claimedBy}`}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {b.status === "AVAILABLE" && (
                        <button
                          type="button"
                          onClick={() => handleClaim(b.id)}
                          className="btn-cobalt whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold"
                        >
                          Claim as {actor}
                        </button>
                      )}
                      {b.status === "LOCKED" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCompetingClaim(b.id)}
                            className="btn-frost whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#BE123C]"
                          >
                            Try competing claim
                          </button>
                          {b.claimedBy === actor && (
                            <button
                              type="button"
                              onClick={() => handleConfirm(b.id)}
                              className="btn-cobalt whitespace-nowrap shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold"
                            >
                              Confirm pickup
                            </button>
                          )}
                        </>
                      )}
                      {b.status === "PICKED_UP" && (
                        <span className="font-mono-tabular text-xs font-medium text-[#0D9488]">
                          In transit
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "shelters" && (
            <div className="divide-y divide-[rgba(15,23,42,0.09)] rounded-xl border border-[rgba(15,23,42,0.09)]">
              {shelters.map((s) => {
                const isShort = s.stock < s.min;
                return (
                  <div
                    key={s.id}
                    className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
                  >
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
                            : "Healthy stock"}
                        </span>{" "}
                        · Match: {s.match} ({s.bundle})
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular w-20 text-right text-xs text-[#0F172A]">
                        {s.stock} / {s.min} min
                      </span>
                      <button
                        type="button"
                        onClick={() => adjustShelter(s.id, -3)}
                        aria-label={`Decrease ${s.name} stock by 3`}
                        className="btn-frost rounded-lg p-1.5"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustShelter(s.id, 3)}
                        aria-label={`Increase ${s.name} stock by 3`}
                        className="btn-frost rounded-lg p-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === "log" && (
            <div>
              {logs.length === 0 ? (
                <div className="rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] p-8 text-center text-sm text-[#64748B]">
                  No actions recorded yet. Claim a bundle or adjust shelter
                  stock to see live events here.
                </div>
              ) : (
                <div className="divide-y divide-[rgba(15,23,42,0.09)] rounded-xl border border-[rgba(15,23,42,0.09)]">
                  {logs.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-baseline gap-3 px-4 py-3 text-xs"
                    >
                      <span className="font-mono-tabular text-[#64748B]">
                        {entry.time}
                      </span>
                      <span
                        className={`font-mono-tabular font-semibold ${
                          entry.tone === "cobalt"
                            ? "text-[#2563EB]"
                            : entry.tone === "rose"
                              ? "text-[#BE123C]"
                              : "text-[#0D9488]"
                        }`}
                      >
                        {entry.code}
                      </span>
                      <span className="text-[#0F172A]">{entry.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-6 py-3.5">
          <span className="text-xs text-[#64748B]">
            Full live workspace available on AWS Amplify &amp; `/dispatch`
          </span>
          <a
            href="https://main.dp221kandjuwk.amplifyapp.com/dispatch/"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
          >
            Open Live AWS App
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
}
