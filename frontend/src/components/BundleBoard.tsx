"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { MapBoundary } from "@/components/board/MapBoundary";
import {
  Lock,
  MapPin,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Timer,
} from "lucide-react";
import {
  askDispatch,
  claimBundle,
  confirmPickup,
  isLiveApi,
  listBundles,
  listShelters,
  releaseBundle,
  resetDemo,
  submitCheckin,
  triggerSweep,
  updateShelterStock,
} from "@/lib/api";
import { VOLUNTEERS } from "@/lib/mock-data";
import type {
  AskDispatchResponse,
  Bundle,
  BundleStatus,
  CheckinEntry,
  DispatchAlert,
  Shelter,
} from "@/lib/types";

const DispatchMap = dynamic(() => import("@/components/DispatchMap"), {
  ssr: false,
});
const MAP_API_URL = process.env.NEXT_PUBLIC_API_URL || undefined;

const STORAGE_KEY = "blanket_run_volunteer_id";

interface Notice {
  id: number;
  kind: "success" | "conflict" | "info";
  title: string;
  detail: string;
  code?: string;
}

function formatRemaining(expiresAt: number | undefined, now: number): string {
  if (!expiresAt || now === 0) return "—";
  const diffSec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  if (diffSec === 0) return "Expiring";
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return mins > 0
    ? `${mins}m ${String(secs).padStart(2, "0")}s`
    : `${secs}s`;
}

function leaseProgressPct(expiresAt: number | undefined, now: number): number {
  if (!expiresAt || now === 0) return 0;
  const remainingMs = Math.max(0, expiresAt - now);
  const totalMs = 45 * 60 * 1000;
  return Math.min(100, Math.max(4, Math.round((remainingMs / totalMs) * 100)));
}

function volunteerName(id?: string): string {
  if (!id) return "—";
  return VOLUNTEERS.find((v) => v.id === id)?.name ?? id;
}

const STATUS_STYLE: Record<
  BundleStatus,
  { label: string; color: string }
> = {
  AVAILABLE: {
    label: "Available",
    color: "text-[#0D9488]",
  },
  LOCKED: {
    label: "Locked",
    color: "text-[#2563EB]",
  },
  PICKED_UP: {
    label: "Picked up",
    color: "text-[#0284C7]",
  },
  DELIVERED: {
    label: "Delivered",
    color: "text-[#64748B]",
  },
};

export function BundleBoard() {
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [racing, setRacing] = useState(false);
  const [raceBundleId, setRaceBundleId] = useState<string>("");
  const [raceResult, setRaceResult] = useState<{
    bundleId: string;
    attempts: Array<{ volunteerId: string; status: number; detail: string }>;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [busyShelterId, setBusyShelterId] = useState<string | null>(null);
  const [checkinNote, setCheckinNote] = useState("");
  const [submittingCheckin, setSubmittingCheckin] = useState(false);
  const [checkins, setCheckins] = useState<CheckinEntry[]>([]);
  const [askQuestion, setAskQuestion] = useState(
    "Where am I needed most right now?",
  );
  const [asking, setAsking] = useState(false);
  const [askResult, setAskResult] = useState<AskDispatchResponse | null>(null);
  const [dispatchLog, setDispatchLog] = useState<
    Array<DispatchAlert & { shelterName: string; timestamp: number }>
  >([]);
  const [volunteerId, setVolunteerId] = useState<string>("harshit");
  const [zoneFilter, setZoneFilter] = useState<string>("All");
  const [now, setNow] = useState<number>(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);

  const handleMapError = useCallback((message: string) => {
    setMapError(message);
  }, []);

  const focusBundleId = useMemo(
    () =>
      bundles.find((b) => b.status === "PICKED_UP")?.id ??
      bundles.find((b) => b.status === "LOCKED")?.id,
    [bundles],
  );

  const pushNotice = useCallback(
    (
      kind: Notice["kind"],
      title: string,
      detail: string,
      code?: string,
    ) => {
      setNotice({ id: Date.now(), kind, title, detail, code });
    },
    [],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && VOLUNTEERS.some((v) => v.id === saved)) {
        setVolunteerId(saved);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const refresh = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    const [bundleRes, shelterRes] = await Promise.all([
      listBundles(),
      listShelters(),
    ]);
    if (bundleRes.ok && bundleRes.data) {
      setBundles(bundleRes.data.bundles);
      setNow(bundleRes.data.serverTime ?? Date.now());
    }
    if (shelterRes.ok && shelterRes.data) {
      setShelters(shelterRes.data.shelters);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    const initial = setTimeout(() => {
      void refresh();
    }, 0);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = isLiveApi ? setInterval(() => void refresh(), 3000) : null;
    return () => {
      clearTimeout(initial);
      clearInterval(tick);
      if (poll) clearInterval(poll);
    };
  }, [refresh]);

  const handleVolunteerChange = (nextId: string) => {
    setVolunteerId(nextId);
    window.localStorage.setItem(STORAGE_KEY, nextId);
  };

  const handleClaim = async (bundle: Bundle) => {
    setBusyId(bundle.id);
    const res = await claimBundle(bundle.id, volunteerId);
    setBusyId(null);

    if (res.ok && res.data) {
      setBundles((prev) =>
        prev.map((b) => (b.id === bundle.id ? res.data!.bundle : b)),
      );
      pushNotice(
        "success",
        `Bundle #${bundle.id} locked for ${volunteerName(volunteerId)}`,
        "45-minute pickup lease started. Confirm once collected.",
        "200 OK",
      );
      return;
    }

    if (res.status === 409) {
      if (res.data?.bundle) {
        setBundles((prev) =>
          prev.map((b) => (b.id === bundle.id ? res.data!.bundle : b)),
        );
      } else {
        void refresh();
      }
      pushNotice(
        "conflict",
        `Bundle #${bundle.id} already claimed`,
        "Another volunteer locked this bundle first. Choose another available bundle.",
        "409 Conflict",
      );
      return;
    }

    pushNotice(
      "conflict",
      `Could not claim bundle #${bundle.id}`,
      res.error ?? "Check your connection and try again.",
    );
  };

  const handleConfirm = async (bundle: Bundle) => {
    setBusyId(bundle.id);
    const res = await confirmPickup(bundle.id, volunteerId);
    setBusyId(null);

    if (res.ok && res.data) {
      setBundles((prev) =>
        prev.map((b) => (b.id === bundle.id ? res.data!.bundle : b)),
      );
      pushNotice(
        "success",
        `Pickup confirmed for #${bundle.id}`,
        `${bundle.items} marked as picked up.`,
        "200 OK",
      );
    } else {
      void refresh();
      pushNotice(
        "conflict",
        `Could not confirm #${bundle.id}`,
        res.error ?? "Your 45-minute lease may have expired.",
        "409 Conflict",
      );
    }
  };

  const handleRelease = async (bundle: Bundle) => {
    setBusyId(bundle.id);
    const res = await releaseBundle(bundle.id, volunteerId);
    setBusyId(null);

    if (res.ok && res.data) {
      setBundles((prev) =>
        prev.map((b) => (b.id === bundle.id ? res.data!.bundle : b)),
      );
      pushNotice(
        "info",
        `Released bundle #${bundle.id}`,
        "Returned to the pool so another volunteer can claim it.",
        "200 OK",
      );
    } else {
      void refresh();
      pushNotice(
        "conflict",
        `Could not release #${bundle.id}`,
        res.error ?? "Refresh the board and try again.",
      );
    }
  };

  const handleSweep = async () => {
    setSweeping(true);
    const res = await triggerSweep();
    setSweeping(false);

    if (res.ok && res.data) {
      await refresh();
      const count = res.data.sweptCount;
      pushNotice(
        count > 0 ? "success" : "info",
        count > 0
          ? `Swept ${count} expired lease${count === 1 ? "" : "s"}`
          : "No expired leases found",
        count > 0
          ? `Bundles ${res.data.sweptIds.join(", ")} returned to Available.`
          : "All locked bundles are still within their lease window.",
        "200 OK",
      );
    } else {
      pushNotice(
        "conflict",
        "Lease sweep failed",
        res.error ?? "Unable to run sweep.",
      );
    }
  };

  const handleTriggerShortage = async (shelter: Shelter) => {
    setBusyShelterId(shelter.id);
    const targetBlankets = Math.max(2, shelter.threshold.blankets - 10);
    const res = await updateShelterStock(shelter.id, {
      blankets: targetBlankets,
    });
    setBusyShelterId(null);

    if (res.ok && res.data) {
      setShelters((prev) =>
        prev.map((s) => (s.id === shelter.id ? res.data!.shelter : s)),
      );
      const alert = res.data.dispatchAlert;
      if (alert) {
        setDispatchLog((prev) => [
          {
            ...alert,
            shelterName: shelter.name,
            timestamp: res.data!.serverTime,
          },
          ...prev,
        ]);
      }
      pushNotice(
        "conflict",
        `Shortage triggered at ${shelter.name}`,
        alert
          ? `Matched ${alert.volunteerName} (${alert.vehicle}). ${alert.snsPublished ? "SNS alert sent." : "SNS ready when deployed."}`
          : `Blankets dropped to ${targetBlankets} (threshold ${shelter.threshold.blankets}).`,
        alert?.snsPublished ? "SNS Published" : "Threshold crossed",
      );
    }
  };

  const handleRestock = async (shelter: Shelter) => {
    setBusyShelterId(shelter.id);
    const res = await updateShelterStock(shelter.id, {
      blankets: shelter.threshold.blankets + 8,
      jackets: shelter.threshold.jackets + 4,
      kidsWear: shelter.threshold.kidsWear + 3,
    });
    setBusyShelterId(null);

    if (res.ok && res.data) {
      setShelters((prev) =>
        prev.map((s) => (s.id === shelter.id ? res.data!.shelter : s)),
      );
      pushNotice(
        "success",
        `Restocked ${shelter.name}`,
        "All supply counts are back above threshold.",
        "200 OK",
      );
    }
  };

  const handleCheckinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const note = checkinNote.trim();
    if (!note) return;

    setSubmittingCheckin(true);
    const res = await submitCheckin(volunteerId, note);
    setSubmittingCheckin(false);

    if (res.ok && res.data) {
      setCheckinNote("");
      setCheckins((prev) => [res.data!, ...prev].slice(0, 5));
      pushNotice(
        "success",
        `Check-in saved for ${volunteerName(volunteerId)}`,
        res.data.remoraIngested
          ? "Ingested into Remora volunteer memory."
          : "Stored in DynamoDB volunteer record.",
        res.data.remoraIngested ? "Remora Sync" : "200 OK",
      );
    } else {
      pushNotice("conflict", "Check-in failed", res.error ?? "Try again.");
    }
  };

  const handleAskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = askQuestion.trim();
    if (!q) return;

    setAsking(true);
    const res = await askDispatch(volunteerId, q);
    setAsking(false);

    if (res.ok && res.data) {
      setAskResult(res.data);
    } else {
      pushNotice("conflict", "Dispatch query failed", res.error ?? "Try again.");
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    const res = await resetDemo();
    setResetting(false);

    if (res.ok) {
      setDispatchLog([]);
      setAskResult(null);
      setRaceResult(null);
      await refresh();
      pushNotice(
        "info",
        "Demo data reset",
        "All 8 bundles and 4 shelters restored to their starting state.",
        "200 OK",
      );
    } else {
      pushNotice(
        "conflict",
        "Reset failed",
        res.error ?? "Unable to reset demo data.",
      );
    }
  };

  const handleSimulateRace = async () => {
    const available = bundles.filter((b) => b.status === "AVAILABLE");
    const targetId =
      raceBundleId && available.some((b) => b.id === raceBundleId)
        ? raceBundleId
        : available[0]?.id;

    if (!targetId) {
      pushNotice(
        "conflict",
        "No available bundle to race",
        "Click Reset demo to restore available bundles first.",
      );
      return;
    }

    setRacing(true);
    const [r1, r2] = await Promise.all([
      claimBundle(targetId, "harshit"),
      claimBundle(targetId, "prasanna"),
    ]);
    setRacing(false);

    setRaceResult({
      bundleId: targetId,
      attempts: [
        {
          volunteerId: "harshit",
          status: r1.status,
          detail: r1.ok
            ? "Won lock (45m lease)"
            : (r1.error ?? "Rejected by DynamoDB condition"),
        },
        {
          volunteerId: "prasanna",
          status: r2.status,
          detail: r2.ok
            ? "Won lock (45m lease)"
            : (r2.error ?? "Rejected by DynamoDB condition"),
        },
      ],
    });
    await refresh();
  };

  const zones = useMemo(() => {
    const unique = Array.from(new Set(bundles.map((b) => b.zone))).sort();
    return ["All", ...unique];
  }, [bundles]);

  const filtered = useMemo(() => {
    if (zoneFilter === "All") return bundles;
    return bundles.filter((b) => b.zone === zoneFilter);
  }, [bundles, zoneFilter]);

  const counts = useMemo(() => {
    return {
      total: bundles.length,
      available: bundles.filter((b) => b.status === "AVAILABLE").length,
      locked: bundles.filter((b) => b.status === "LOCKED").length,
      pickedUp: bundles.filter((b) => b.status === "PICKED_UP").length,
    };
  }, [bundles]);

  const activeVolunteer = VOLUNTEERS.find((v) => v.id === volunteerId);

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#0F172A]">
      {/* Sticky Top Bar: Glassmorphism */}
      <header className="sticky top-0 z-40 border-b border-white/60 bg-white/70 shadow-[0_8px_32px_-16px_rgba(15,23,42,0.12)] backdrop-blur-md backdrop-saturate-150">
        <div className="mx-auto flex min-h-[72px] max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="font-display whitespace-nowrap shrink-0 text-lg font-extrabold tracking-[-0.03em] text-[#0F172A]"
            >
              Blanket Run
            </Link>

            <nav className="hidden items-center gap-5 lg:flex">
              {[
                { href: "#race", label: "Claim Race" },
                { href: "#manifest", label: "Manifest" },
                { href: "#shelters", label: "Shelters" },
                { href: "#agent", label: "Remora & SNS" },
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
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-mono-tabular hidden text-xs font-medium sm:inline ${
                isLiveApi ? "text-[#0D9488]" : "text-[#64748B]"
              }`}
            >
              {isLiveApi ? "Live AWS API" : "Local mock"}
            </span>

            <div className="flex items-center gap-1.5 rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-2.5 py-1.5">
              <span className="text-xs text-[#64748B]">Acting as:</span>
              <select
                aria-label="Active volunteer"
                value={volunteerId}
                onChange={(e) => handleVolunteerChange(e.target.value)}
                className="bg-transparent text-xs font-semibold text-[#0F172A] outline-none"
              >
                {VOLUNTEERS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.vehicle})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleSweep()}
              disabled={sweeping}
              className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              <Timer className="h-3.5 w-3.5 text-[#2563EB]" />
              {sweeping ? "Sweeping..." : "Run lease sweep"}
            </button>

            <button
              type="button"
              onClick={() => void refresh(true)}
              className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
              />
              Sync
            </button>

            <button
              type="button"
              onClick={() => void handleResetDemo()}
              disabled={resetting}
              className="btn-frost inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium text-[#475569] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {resetting ? "Resetting..." : "Reset demo"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Notice Banner */}
        {notice && (
          <div
            key={notice.id}
            role="status"
            className={`notice-enter mb-6 flex flex-col justify-between gap-2 rounded-2xl border px-5 py-3.5 shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)] sm:flex-row sm:items-center ${
              notice.kind === "conflict"
                ? "border-[#E11D48]/30 bg-[#FFF1F2] text-[#BE123C]"
                : notice.kind === "success"
                  ? "border-[#0D9488]/30 bg-[#F0FDFA] text-[#0F766E]"
                  : "border-[rgba(15,23,42,0.09)] bg-white text-[#0F172A]"
            }`}
          >
            <div>
              <p className="text-sm font-semibold">{notice.title}</p>
              <p className="text-xs opacity-90">{notice.detail}</p>
            </div>
            <div className="flex items-center gap-3">
              {notice.code && (
                <span className="font-mono-tabular text-xs font-semibold">
                  {notice.code}
                </span>
              )}
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-semibold underline underline-offset-2 opacity-80 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Live Delhi Map */}
        <section aria-label="Live Delhi supply map" className="mb-8">
          <MapBoundary onError={handleMapError}>
            <DispatchMap
              bundles={bundles}
              shelters={shelters}
              focusBundleId={focusBundleId}
              apiUrl={MAP_API_URL}
              onError={handleMapError}
            />
          </MapBoundary>
          {mapError && (
            <p className="mt-2 text-xs text-[#64748B]" role="status">
              Map unavailable ({mapError}). The dispatch board below works
              without it.
            </p>
          )}
        </section>

        {/* 1. Simulate 2-Tab Claim Race */}
        <section
          id="race"
          className="mb-8 overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]"
        >
          <div className="flex flex-col gap-3 border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold tracking-[-0.02em] text-[#0F172A]">
                Simulate 2-tab claim race
              </h2>
              <p className="mt-0.5 text-xs text-[#475569]">
                Fires two parallel{" "}
                <code className="font-mono-tabular rounded bg-white px-1.5 py-0.5 text-[11px] text-[#0F172A]">
                  POST /bundles/&#123;id&#125;/claim
                </code>{" "}
                requests (Harshit vs Prasanna) against DynamoDB.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Bundle for race simulation"
                value={
                  raceBundleId ||
                  bundles.find((b) => b.status === "AVAILABLE")?.id ||
                  ""
                }
                onChange={(e) => setRaceBundleId(e.target.value)}
                className="font-mono-tabular rounded-xl border border-[rgba(15,23,42,0.09)] bg-white px-3 py-1.5 text-xs text-[#0F172A]"
              >
                {bundles
                  .filter((b) => b.status === "AVAILABLE")
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      #{b.id} ({b.items})
                    </option>
                  ))}
              </select>

              <button
                type="button"
                disabled={
                  racing || !bundles.some((b) => b.status === "AVAILABLE")
                }
                onClick={() => void handleSimulateRace()}
                className="btn-cobalt whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {racing ? "Racing DynamoDB..." : "Fire 2 parallel claims"}
              </button>
            </div>
          </div>

          {(racing || raceResult) && (
            <div className="grid gap-4 p-6 sm:grid-cols-2">
              {racing
                ? ["harshit", "prasanna"].map((id, idx) => (
                    <div
                      key={id}
                      className="rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#0F172A]">
                          Tab {idx + 1} · {volunteerName(id)}
                        </span>
                        <span className="font-mono-tabular text-xs font-semibold text-[#2563EB]">
                          In flight
                        </span>
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white">
                        <div className="race-bar h-full w-full rounded-full bg-[#2563EB]" />
                      </div>
                    </div>
                  ))
                : raceResult?.attempts.map((a) => {
                    const won = a.status === 200;
                    return (
                      <div
                        key={a.volunteerId}
                        className={`arrival-rise rounded-xl border p-4 ${
                          won
                            ? "border-[#2563EB]/25 bg-[#EFF6FF]"
                            : "border-[#E11D48]/25 bg-[#FFF1F2]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-[#0F172A]">
                            Tab {a.volunteerId === "harshit" ? "1" : "2"} ·{" "}
                            {volunteerName(a.volunteerId)} on #
                            {raceResult.bundleId}
                          </span>
                          <span
                            className={`font-mono-tabular text-xs font-semibold ${
                              won ? "text-[#2563EB]" : "text-[#BE123C]"
                            }`}
                          >
                            {a.status} {won ? "OK" : "Conflict"}
                          </span>
                        </div>
                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white">
                          <div
                            className={`h-full rounded-full ${
                              won ? "w-full bg-[#2563EB]" : "w-3/4 bg-[#E11D48]"
                            }`}
                          />
                        </div>
                        <p className="mt-2 text-xs text-[#475569]">
                          {a.detail}
                        </p>
                      </div>
                    );
                  })}
            </div>
          )}
        </section>

        {/* 2. Bundle Dispatch Manifest */}
        <section id="manifest">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-[-0.03em] text-[#0F172A]">
                Bundle dispatch manifest
              </h1>
              <p className="font-mono-tabular mt-1 text-xs text-[#64748B]">
                {counts.available} available · {counts.locked} locked ·{" "}
                {counts.pickedUp} in transit
              </p>
            </div>

            <div
              className="flex flex-wrap items-center gap-1 rounded-xl border border-[rgba(15,23,42,0.09)] bg-white p-1"
              role="group"
              aria-label="Filter by zone"
            >
              {zones.map((zone) => {
                const active = zoneFilter === zone;
                return (
                  <button
                    key={zone}
                    type="button"
                    onClick={() => setZoneFilter(zone)}
                    className={`whitespace-nowrap shrink-0 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "bg-[#2563EB] text-white"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    {zone}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
            {loading ? (
              <div className="divide-y divide-[rgba(15,23,42,0.09)]">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-4 px-6 py-4"
                  >
                    <div className="h-4 w-48 animate-pulse rounded bg-[#EAF0F7]" />
                    <div className="h-4 w-28 animate-pulse rounded bg-[#EAF0F7]" />
                    <div className="h-8 w-24 animate-pulse rounded-lg bg-[#EAF0F7]" />
                  </div>
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No bundles in {zoneFilter}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Switch back to All zones to see remaining supply bundles.
                </p>
                <button
                  type="button"
                  onClick={() => setZoneFilter("All")}
                  className="btn-frost mt-4 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
                >
                  Show all zones
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] text-xs font-semibold text-[#475569]">
                      <th className="px-5 py-3">Bundle</th>
                      <th className="px-5 py-3">Supplies</th>
                      <th className="px-5 py-3">Pickup point</th>
                      <th className="px-5 py-3">Zone</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3">Holder &amp; lease</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(15,23,42,0.09)] text-sm">
                    {filtered.map((bundle) => {
                      const isMine = bundle.claimedBy === volunteerId;
                      const isBusy = busyId === bundle.id;
                      const st = STATUS_STYLE[bundle.status];

                      return (
                        <tr
                          key={bundle.id}
                          className="transition-colors duration-150 hover:bg-[#F8FAFC]"
                        >
                          <td className="font-mono-tabular whitespace-nowrap px-5 py-4 text-xs font-semibold text-[#2563EB]">
                            #{bundle.id}
                          </td>

                          <td className="px-5 py-4 font-semibold text-[#0F172A]">
                            {bundle.items}
                          </td>

                          <td className="px-5 py-4 text-xs text-[#475569]">
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 shrink-0 text-[#64748B]" />
                              <span>{bundle.pointName}</span>
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-xs text-[#64748B]">
                            {bundle.zone}
                          </td>

                          <td className="whitespace-nowrap px-5 py-4">
                            <span className={`text-xs font-semibold ${st.color}`}>
                              {st.label}
                            </span>
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-xs text-[#475569]">
                            {bundle.status === "AVAILABLE" ? (
                              <span className="text-[#64748B]">Unassigned</span>
                            ) : bundle.status === "LOCKED" ? (
                              <div className="w-32">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[#0F172A]">
                                    {isMine
                                      ? "You"
                                      : volunteerName(bundle.claimedBy)}
                                  </span>
                                  <span className="font-mono-tabular text-[11px] text-[#2563EB]">
                                    {formatRemaining(bundle.claimExpiresAt, now)}
                                  </span>
                                </div>
                                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#EAF0F7]">
                                  <div
                                    className="h-full rounded-full bg-[#2563EB] transition-all duration-500"
                                    style={{
                                      width: `${leaseProgressPct(bundle.claimExpiresAt, now)}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="font-semibold text-[#0F172A]">
                                {isMine
                                  ? "You"
                                  : volunteerName(bundle.claimedBy)}
                              </span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-5 py-4 text-right">
                            {bundle.status === "AVAILABLE" && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleClaim(bundle)}
                                className="btn-cobalt whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                              >
                                {isBusy
                                  ? "Locking..."
                                  : `Claim as ${activeVolunteer?.name ?? volunteerId}`}
                              </button>
                            )}

                            {bundle.status === "LOCKED" && isMine && (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleConfirm(bundle)}
                                  className="whitespace-nowrap shrink-0 rounded-xl bg-[#0D9488] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0F766E] disabled:opacity-50"
                                >
                                  {isBusy ? "Saving..." : "Confirm pickup"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRelease(bundle)}
                                  className="btn-frost whitespace-nowrap shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                                >
                                  Release
                                </button>
                              </div>
                            )}

                            {bundle.status === "LOCKED" && !isMine && (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                                <Lock className="h-3.5 w-3.5" />
                                Locked
                              </span>
                            )}

                            {bundle.status === "PICKED_UP" && (
                              <span className="text-xs font-semibold text-[#0284C7]">
                                En route
                              </span>
                            )}

                            {bundle.status === "DELIVERED" && (
                              <span className="text-xs text-[#64748B]">
                                Completed
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* 3. Shelter Stock & Shortage Monitor */}
        <section id="shelters" className="mt-10">
          <div className="mb-4">
            <h2 className="text-2xl font-bold tracking-[-0.03em] text-[#0F172A]">
              Shelter stock monitor
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              Live inventory vs minimum thresholds across Delhi night shelters
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] text-xs font-semibold text-[#475569]">
                    <th className="px-5 py-3">Shelter</th>
                    <th className="px-5 py-3">Zone</th>
                    <th className="px-5 py-3">Blankets level</th>
                    <th className="px-5 py-3">Jackets</th>
                    <th className="px-5 py-3">Kids wear</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Demo control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(15,23,42,0.09)] text-sm">
                  {shelters.map((shelter) => {
                    const lowBlankets =
                      shelter.stock.blankets < shelter.threshold.blankets;
                    const lowJackets =
                      shelter.stock.jackets < shelter.threshold.jackets;
                    const lowKids =
                      shelter.stock.kidsWear < shelter.threshold.kidsWear;
                    const hasShortage = lowBlankets || lowJackets || lowKids;
                    const isBusy = busyShelterId === shelter.id;
                    const blanketPct = Math.min(
                      100,
                      Math.round((shelter.stock.blankets / 30) * 100),
                    );

                    return (
                      <tr
                        key={shelter.id}
                        className="transition-colors duration-150 hover:bg-[#F8FAFC]"
                      >
                        <td className="px-5 py-4 font-semibold text-[#0F172A]">
                          {shelter.name}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-xs text-[#64748B]">
                          {shelter.zone}
                        </td>
                        <td className="whitespace-nowrap px-5 py-4">
                          <div className="w-36">
                            <div className="font-mono-tabular flex justify-between text-xs">
                              <span
                                className={
                                  lowBlankets
                                    ? "font-semibold text-[#BE123C]"
                                    : "font-semibold text-[#0D9488]"
                                }
                              >
                                {shelter.stock.blankets}
                              </span>
                              <span className="text-[#64748B]">
                                min {shelter.threshold.blankets}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#EAF0F7]">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  lowBlankets ? "bg-[#E11D48]" : "bg-[#0D9488]"
                                }`}
                                style={{ width: `${blanketPct}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="font-mono-tabular whitespace-nowrap px-5 py-4 text-xs">
                          <span
                            className={
                              lowJackets
                                ? "font-semibold text-[#BE123C]"
                                : "text-[#0F172A]"
                            }
                          >
                            {shelter.stock.jackets}
                          </span>
                          <span className="text-[#64748B]">
                            {" "}
                            / {shelter.threshold.jackets}
                          </span>
                        </td>
                        <td className="font-mono-tabular whitespace-nowrap px-5 py-4 text-xs">
                          <span
                            className={
                              lowKids
                                ? "font-semibold text-[#BE123C]"
                                : "text-[#0F172A]"
                            }
                          >
                            {shelter.stock.kidsWear}
                          </span>
                          <span className="text-[#64748B]">
                            {" "}
                            / {shelter.threshold.kidsWear}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4">
                          <span
                            className={`text-xs font-semibold ${
                              hasShortage ? "text-[#BE123C]" : "text-[#0D9488]"
                            }`}
                          >
                            {hasShortage ? "Shortage" : "Healthy"}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-4 text-right">
                          {hasShortage ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRestock(shelter)}
                              className="whitespace-nowrap shrink-0 rounded-xl bg-[#0D9488] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0F766E] disabled:opacity-50"
                            >
                              {isBusy ? "Saving..." : "Restock"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleTriggerShortage(shelter)
                              }
                              className="btn-frost whitespace-nowrap shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-[#BE123C] disabled:opacity-50"
                            >
                              {isBusy ? "Updating..." : "Trigger shortage"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 4. Remora Memory & Dispatch Agent */}
        <section id="agent" className="mt-10 grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
              <div className="border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-6 py-3.5">
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Volunteer check-in · Remora memory
                </h2>
              </div>
              <div className="p-6">
                <p className="text-xs text-[#475569]">
                  Share your vehicle, zone, or availability so shortage dispatch
                  matches the right person.
                </p>

                <form
                  onSubmit={(e) => void handleCheckinSubmit(e)}
                  className="mt-3 flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    value={checkinNote}
                    onChange={(e) => setCheckinNote(e.target.value)}
                    placeholder="Got a car today, covering South Delhi after 7 PM"
                    className="flex-1 rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] placeholder:text-[#64748B] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={submittingCheckin || !checkinNote.trim()}
                    className="btn-frost inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submittingCheckin ? "Saving..." : "Save check-in"}
                  </button>
                </form>

                {checkins.length > 0 && (
                  <ul className="mt-4 divide-y divide-[rgba(15,23,42,0.09)] border-t border-[rgba(15,23,42,0.09)]">
                    {checkins.map((entry, idx) => (
                      <li
                        key={`${entry.volunteerId}-${entry.serverTime}-${idx}`}
                        className="flex items-start justify-between gap-3 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-[#0F172A]">
                            {volunteerName(entry.volunteerId)}:
                          </span>{" "}
                          <span className="text-[#475569]">{entry.note}</span>
                        </div>
                        <span className="font-mono-tabular shrink-0 text-[11px] font-medium text-[#2563EB]">
                          {entry.remoraIngested ? "Remora" : "Stored"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)]">
              <div className="border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-6 py-3.5">
                <h2 className="text-sm font-bold text-[#0F172A]">
                  Ask dispatch
                </h2>
              </div>
              <div className="p-6">
                <p className="text-xs text-[#475569]">
                  Ranks shelters by shortfall and your check-in context.
                </p>

                <form
                  onSubmit={(e) => void handleAskSubmit(e)}
                  className="mt-3 flex flex-col gap-2 sm:flex-row"
                >
                  <input
                    type="text"
                    value={askQuestion}
                    onChange={(e) => setAskQuestion(e.target.value)}
                    className="flex-1 rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-3.5 py-2 text-sm text-[#0F172A] focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={asking}
                    className="btn-cobalt inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {asking ? "Checking..." : "Ask dispatch"}
                  </button>
                </form>

                {askResult && (
                  <div className="mt-4 rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] p-4">
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {askResult.recommendation}
                    </p>
                    {askResult.remoraContext && (
                      <p className="mt-1.5 text-xs text-[#64748B]">
                        Context used: {askResult.remoraContext}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Dispatch Alert Log */}
          <div className="overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.09)] bg-white shadow-[0_12px_40px_-20px_rgba(15,23,42,0.16)] lg:col-span-5">
            <div className="border-b border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] px-6 py-3.5">
              <h2 className="text-sm font-bold text-[#0F172A]">
                Shortage dispatch log · Amazon SNS
              </h2>
            </div>
            <div className="p-6">
              <p className="text-xs text-[#475569]">
                Shows who was matched and alerted when a shelter crossed below
                threshold.
              </p>

              {dispatchLog.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-[rgba(15,23,42,0.16)] bg-[#F8FAFC] px-4 py-8 text-center text-xs text-[#64748B]">
                  No shortage alerts triggered yet. Click{" "}
                  <strong className="font-semibold text-[#0F172A]">
                    Trigger shortage
                  </strong>{" "}
                  on any shelter above to run matching and dispatch.
                </div>
              ) : (
                <ul className="mt-4 space-y-3">
                  {dispatchLog.map((entry, idx) => (
                    <li
                      key={`${entry.volunteerId}-${entry.timestamp}-${idx}`}
                      className="arrival-rise rounded-xl border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          {entry.shelterName}
                        </span>
                        <span
                          className={`font-mono-tabular text-xs font-semibold ${
                            entry.snsPublished
                              ? "text-[#0D9488]"
                              : "text-[#2563EB]"
                          }`}
                        >
                          {entry.snsPublished ? "SNS Sent" : "Simulated"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#0F172A]">
                        Matched{" "}
                        <span className="font-semibold">
                          {entry.volunteerName}
                        </span>{" "}
                        ({entry.vehicle})
                      </p>
                      <p className="mt-1 text-xs text-[#64748B]">
                        {entry.reason}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
