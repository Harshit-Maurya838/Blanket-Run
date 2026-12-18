"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  askDispatch,
  claimBundle,
  confirmPickup,
  deliverBundle,
  errorBundle,
  errorCode,
  isLiveApi,
  listBundles,
  listShelters,
  releaseBundle,
  resetDemo,
  respondReroute,
  submitCheckin,
  triggerSweep,
  updateShelterStock,
} from "@/lib/api";
import { VOLUNTEERS } from "@/lib/mock-data";
import { RerouteOffers } from "@/components/board/RerouteOffers";
import { MapBoundary } from "@/components/board/MapBoundary";

const DispatchMap = dynamic(() => import("@/components/DispatchMap"), {
  ssr: false,
});
const MAP_API_URL = process.env.NEXT_PUBLIC_API_URL || undefined;
import type {
  AskDispatchResponse,
  Bundle,
  BundleStatus,
  CheckinEntry,
  DispatchAlert,
  ErrorCode,
  Shelter,
} from "@/lib/types";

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

const CODE_MESSAGE: Record<ErrorCode, string> = {
  BUNDLE_TAKEN: "Another volunteer holds this bundle.",
  NOT_YOURS: "This bundle is claimed by someone else.",
  WRONG_STATUS: "The bundle has moved on since you last synced.",
  LEASE_EXPIRED: "Your 45-minute lease ran out. Claim it again.",
  WRONG_SHELTER: "This bundle is headed to a different shelter.",
  NO_OFFER: "That reroute offer is no longer open.",
  STALE_OFFER: "The offer changed. Sync and check the new one.",
  ROUTE_UPSTREAM: "The route service failed.",
};

function describeError(code: ErrorCode | undefined, fallback?: string) {
  return (code && CODE_MESSAGE[code]) ?? fallback ?? "Try again.";
}

function volunteerName(id?: string): string {
  if (!id) return "—";
  return VOLUNTEERS.find((v) => v.id === id)?.name ?? id;
}

const STATUS_BADGE: Record<
  BundleStatus,
  { label: string; dot: string; pill: string }
> = {
  // One-bit: unlit (fog) waiting, lit (sodium) once someone holds it, faded when done.
  AVAILABLE: {
    label: "Available",
    dot: "bg-[var(--mist-2)]",
    pill: "bg-[var(--fog-2)] text-[var(--mist)] border-[var(--fog-4)]",
  },
  LOCKED: {
    label: "Locked",
    dot: "bg-[var(--sodium)]",
    pill: "bg-[var(--fog-2)] text-[var(--sodium)] border-[var(--sodium)]",
  },
  PICKED_UP: {
    label: "Picked up",
    dot: "bg-[var(--sky)]",
    pill: "bg-[var(--sodium)] text-[var(--sky)] border-[var(--sodium)]",
  },
  DELIVERED: {
    label: "Delivered",
    dot: "bg-[var(--fog-4)]",
    pill: "bg-[var(--fog-1)] text-[var(--mist-3)] border-[var(--fog-3)]",
  },
};

function PinIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[var(--mist-3)]"
    >
      <path
        d="M8 14.25s4.5-4.05 4.5-7.75a4.5 4.5 0 1 0-9 0c0 3.7 4.5 7.75 4.5 7.75Z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="8" cy="6.5" r="1.5" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function RefreshIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={spinning ? "animate-spin" : ""}
    >
      <path
        d="M13.5 8a5.5 5.5 0 1 1-1.35-3.6M13.5 2.75v2.5H11"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="3.25"
        y="7.25"
        width="9.5"
        height="6.5"
        rx="1.5"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path
        d="M5.25 7.25V5a2.75 2.75 0 1 1 5.5 0v2.25"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BundleBoard() {
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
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
  const [checkinAvailable, setCheckinAvailable] = useState(true);
  const [targetChoice, setTargetChoice] = useState<Record<string, string>>({});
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

  const putBundle = useCallback((next: Bundle) => {
    setBundles((prev) => prev.map((b) => (b.id === next.id ? next : b)));
  }, []);

  const shelterName = (id?: string) =>
    shelters.find((s) => s.id === id)?.name ?? id ?? "—";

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
    try {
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
      const failed = [bundleRes, shelterRes].find((r) => !r.ok);
      setLoadError(
        failed ? (failed.error ?? `Request failed (${failed.status})`) : null,
      );
    } catch {
      setLoadError("Could not reach the dispatch API.");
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
      const current = errorBundle(res);
      if (current) putBundle(current);
      else void refresh();
      pushNotice(
        "conflict",
        `Bundle #${bundle.id} already claimed`,
        describeError(errorCode(res)),
        `409 ${errorCode(res) ?? "Conflict"}`,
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
    const res = await confirmPickup(
      bundle.id,
      volunteerId,
      targetChoice[bundle.id] || undefined,
    );
    setBusyId(null);

    if (res.ok && res.data) {
      putBundle(res.data.bundle);
      pushNotice(
        "success",
        `Pickup confirmed for #${bundle.id}`,
        `${bundle.items} heading to ${shelterName(res.data.bundle.targetShelterId)}.`,
        "200 OK",
      );
    } else {
      void refresh();
      pushNotice(
        "conflict",
        `Could not confirm #${bundle.id}`,
        describeError(errorCode(res), res.error),
        `${res.status} ${errorCode(res) ?? ""}`.trim(),
      );
    }
  };

  const handleDeliver = async (bundle: Bundle) => {
    if (!bundle.targetShelterId) return;
    setBusyId(bundle.id);
    const res = await deliverBundle(
      bundle.id,
      volunteerId,
      bundle.targetShelterId,
    );
    setBusyId(null);

    if (res.ok && res.data) {
      const { bundle: delivered, shelter } = res.data;
      putBundle(delivered);
      setShelters((prev) =>
        prev.map((s) => (s.id === shelter.id ? shelter : s)),
      );
      pushNotice(
        "success",
        `Delivered #${bundle.id} to ${shelter.name}`,
        `${bundle.items} added to shelter stock.`,
        "200 OK",
      );
      return;
    }

    const current = errorBundle(res);
    if (current) putBundle(current);
    else void refresh();
    pushNotice(
      "conflict",
      `Could not deliver #${bundle.id}`,
      describeError(errorCode(res), res.error),
      `${res.status} ${errorCode(res) ?? ""}`.trim(),
    );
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
        describeError(errorCode(res), res.error),
      );
    }
  };

  const handleReroute = async (bundle: Bundle, accept: boolean) => {
    const offer = bundle.rerouteOffer;
    if (!offer) return;
    setBusyId(bundle.id);
    const res = await respondReroute(
      bundle.id,
      volunteerId,
      accept,
      offer.createdAt,
    );
    setBusyId(null);

    if (res.ok && res.data) {
      const { bundle: next, dispatchAlert } = res.data;
      putBundle(next);
      if (dispatchAlert) {
        setDispatchLog((prev) => [
          {
            ...dispatchAlert,
            shelterName: shelterName(offer.to),
            timestamp: res.data!.serverTime,
          },
          ...prev,
        ]);
      }
      pushNotice(
        accept ? "success" : "info",
        accept
          ? `Rerouted #${bundle.id} to ${shelterName(offer.to)}`
          : `Kept #${bundle.id} on its way to ${shelterName(offer.from)}`,
        accept
          ? `Deliver there instead of ${shelterName(offer.from)}.`
          : dispatchAlert
            ? `Matched ${dispatchAlert.volunteerName} (${dispatchAlert.vehicle}) for ${shelterName(offer.to)} instead.`
            : "No available volunteer to match for the shortage.",
        "200 OK",
      );
      return;
    }

    // A stale or answered offer: show the bundle as the server has it now.
    const current = errorBundle(res);
    if (current) putBundle(current);
    else void refresh();
    pushNotice(
      "conflict",
      `Reroute for #${bundle.id} not applied`,
      describeError(errorCode(res), res.error),
      `${res.status} ${errorCode(res) ?? ""}`.trim(),
    );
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
    // threshold - 14: Yamuna Pushta goes 24 -> 6, as in the demo script
    const targetBlankets = Math.max(2, shelter.threshold.blankets - 14);
    const res = await updateShelterStock(shelter.id, {
      blankets: targetBlankets,
    });
    setBusyShelterId(null);

    if (res.ok && res.data) {
      setShelters((prev) =>
        prev.map((s) => (s.id === shelter.id ? res.data!.shelter : s)),
      );
      const alert = res.data.dispatchAlert;
      const reroute = res.data.reroute;
      if (reroute) void refresh(); // the offer lives on the bundle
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
        reroute
          ? `Reroute offered to bundle #${reroute.bundleId}, already on the road. No new volunteer alerted.`
          : alert
          ? `Matched ${alert.volunteerName} (${alert.vehicle}). ${alert.snsPublished ? "SNS alert sent." : "SNS ready when deployed."}`
          : `Blankets dropped to ${targetBlankets} (threshold ${shelter.threshold.blankets}).`,
        reroute
          ? "Reroute offered"
          : alert?.snsPublished
            ? "SNS Published"
            : "Threshold crossed",
      );
    } else {
      pushNotice(
        "conflict",
        `Could not update ${shelter.name}`,
        res.error ?? "Try again.",
      );
    }
  };

  const handleCheckinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const note = checkinNote.trim();
    if (!note) return;

    setSubmittingCheckin(true);
    const res = await submitCheckin(volunteerId, note, checkinAvailable);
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
    } else {
      pushNotice(
        "conflict",
        `Could not restock ${shelter.name}`,
        res.error ?? "Try again.",
      );
    }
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

  // Frame the driver's own trip: an open reroute offer first, then any active route.
  const focusBundleId = useMemo(() => {
    const mine = bundles.filter(
      (b) =>
        b.status === "PICKED_UP" &&
        b.claimedBy === volunteerId &&
        b.targetShelterId,
    );
    return (mine.find((b) => b.rerouteOffer) ?? mine[0])?.id;
  }, [bundles, volunteerId]);

  const handleMapError = useCallback((message: string) => {
    setMapError(message);
  }, []);

  const retryButton = (
    <button
      type="button"
      onClick={() => void refresh(true)}
      className="btn-tactile mt-4 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-3 py-1.5 text-xs font-medium text-[var(--mist)] hover:bg-[var(--fog-2)]"
    >
      {refreshing ? "Retrying..." : "Retry"}
    </button>
  );

  return (
    <div className="kohra min-h-screen bg-[var(--sky)] text-[var(--mist)]">
      {/* Top Bar */}
      <header className="border-b border-[var(--fog-3)] bg-[var(--fog-1)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-8 w-8 items-center justify-center rounded-none bg-[var(--sodium)] text-[var(--sky)] transition-colors hover:brightness-110"
              aria-label="Blanket Run home"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M3 4.5h10M3 8h10M3 11.5h6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </Link>
            <div>
              <div className="flex items-center gap-2.5">
                <Link
                  href="/"
                  className="text-base kohra-display font-extrabold tracking-[-0.02em] text-[var(--mist)] hover:text-[var(--sodium)]"
                >
                  Blanket Run
                </Link>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-none border px-2 py-0.5 text-xs font-medium ${
                    isLiveApi
                      ? "border-[var(--sodium)] bg-[var(--fog-2)] text-[var(--sodium)]"
                      : "border-[var(--fog-3)] bg-[var(--fog-2)] text-[var(--mist-2)]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isLiveApi ? "bg-[var(--sodium)]" : "bg-[var(--fog-4)]"
                    }`}
                  />
                  {isLiveApi ? "Live API" : "Local mock"}
                </span>
              </div>
              <p className="text-xs text-[var(--mist-2)]">
                Delhi winter supply dispatch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-2.5 py-1.5">
              <span className="text-xs text-[var(--mist-2)]">Volunteer</span>
              <select
                aria-label="Active volunteer"
                value={volunteerId}
                onChange={(e) => handleVolunteerChange(e.target.value)}
                className="bg-transparent text-sm font-medium text-[var(--mist)] outline-none"
              >
                {VOLUNTEERS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} — {v.vehicle}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleSweep()}
              disabled={sweeping}
              className="btn-tactile inline-flex items-center gap-1.5 rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] px-3 py-1.5 text-xs font-medium text-[var(--mist)] hover:border-[var(--fog-4)] hover:bg-[var(--fog-2)] disabled:opacity-50"
            >
              {sweeping ? "Sweeping..." : "Run lease sweep"}
            </button>

            <button
              type="button"
              onClick={() => void refresh(true)}
              className="btn-tactile inline-flex items-center gap-1.5 rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] px-3 py-1.5 text-xs font-medium text-[var(--mist)] hover:border-[var(--fog-4)] hover:bg-[var(--fog-2)]"
            >
              <RefreshIcon spinning={refreshing} />
              Sync
            </button>

            <button
              type="button"
              onClick={() => void handleResetDemo()}
              disabled={resetting}
              className="btn-tactile inline-flex items-center gap-1.5 rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] px-3 py-1.5 text-xs font-medium text-[var(--mist-2)] hover:border-[var(--fog-4)] hover:text-[var(--mist)] disabled:opacity-50"
            >
              {resetting ? "Resetting..." : "Reset demo"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {/* Notice Banner / Toast */}
        {notice && (
          <div
            key={notice.id}
            role="status"
            className={`notice-enter mb-5 flex flex-col justify-between gap-2 rounded-none border px-4 py-3 sm:flex-row sm:items-center ${
              notice.kind === "conflict"
                ? "border-[var(--fog-4)] bg-[var(--fog-2)] text-[var(--mist)]"
                : notice.kind === "success"
                  ? "border-[var(--sodium)] bg-[var(--fog-2)] text-[var(--sodium)]"
                  : "border-[var(--fog-3)] bg-[var(--fog-1)] text-[var(--mist)]"
            }`}
          >
            <div>
              <p className="text-sm font-semibold">{notice.title}</p>
              <p className="text-xs opacity-85">{notice.detail}</p>
            </div>
            <div className="flex items-center gap-3">
              {notice.code && (
                <span className="rounded-none border border-current/20 px-2 py-0.5 font-mono text-xs font-medium">
                  {notice.code}
                </span>
              )}
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-medium underline underline-offset-2 opacity-75 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Toolbar: Counts + Zone Filters */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg kohra-display font-extrabold tracking-[-0.02em] text-[var(--mist)]">
              Bundle dispatch manifest
            </h2>
            {loading ? (
              <div
                className="mt-1.5 h-4 w-56 animate-pulse rounded-none bg-[var(--fog-2)]"
                aria-label="Loading bundle counts"
              />
            ) : (
            <p className="mt-0.5 text-sm text-[var(--mist-2)]">
              <span className="tabular-nums font-medium text-[var(--mist)]">
                {counts.available}
              </span>{" "}
              available to claim,{" "}
              <span className="tabular-nums font-medium text-[var(--mist)]">
                {counts.locked}
              </span>{" "}
              locked,{" "}
              <span className="tabular-nums font-medium text-[var(--mist)]">
                {counts.pickedUp}
              </span>{" "}
              in transit
            </p>
            )}
          </div>

          <div
            className="flex flex-wrap items-center gap-1.5"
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
                  className={`btn-tactile rounded-none px-3 py-1 text-xs font-medium ${
                    active
                      ? "bg-[var(--sodium)] text-[var(--sky)]"
                      : "border border-[var(--fog-3)] bg-[var(--fog-1)] text-[var(--mist-2)] hover:border-[var(--fog-4)] hover:text-[var(--mist)]"
                  }`}
                >
                  {zone}
                </button>
              );
            })}
          </div>
        </div>

        {loadError && !loading && bundles.length > 0 && (
          <div
            role="alert"
            className="mb-5 flex flex-col gap-2 rounded-none border border-[var(--fog-4)] bg-[var(--fog-2)] px-4 py-3 text-[var(--mist)] sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="text-xs">
              <span className="font-semibold">Sync failed:</span> {loadError}{" "}
              Showing the last synced board.
            </p>
            <button
              type="button"
              onClick={() => void refresh(true)}
              className="btn-tactile self-start text-xs font-medium underline underline-offset-2 sm:self-auto"
            >
              {refreshing ? "Retrying..." : "Retry"}
            </button>
          </div>
        )}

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
          <p className="mb-5 text-xs text-[var(--mist-3)]" role="status">
            Map unavailable ({mapError}). The board below works without it.
          </p>
        )}

        <RerouteOffers
          bundles={bundles}
          shelters={shelters}
          volunteerId={volunteerId}
          busyId={busyId}
          onRespond={(b, accept) => void handleReroute(b, accept)}
        />

        {/* Simulate 2-Tab Race Panel */}
        <section className="mb-6 rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--mist)]">
                Simulate 2-tab claim race
              </h2>
              <p className="mt-0.5 text-xs text-[var(--mist-2)]">
                Fires two parallel{" "}
                <code className="rounded-none bg-[var(--fog-2)] px-1 py-0.5 font-mono text-[11px]">
                  POST /claim
                </code>{" "}
                requests (Harshit vs Prasanna) at the same millisecond.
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
                className="w-full min-w-0 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-2.5 py-1.5 font-mono text-xs text-[var(--mist)] sm:w-auto"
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
                className="btn-tactile rounded-none bg-[var(--sodium)] px-3.5 py-1.5 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
              >
                {racing ? "Racing..." : "Fire 2 parallel claims"}
              </button>
            </div>
          </div>

          {raceResult && (
            <div className="mt-4 grid gap-3 border-t border-[var(--fog-3)] pt-4 sm:grid-cols-2">
              {raceResult.attempts.map((a) => {
                const won = a.status === 200;
                return (
                  <div
                    key={a.volunteerId}
                    className={`rounded-none border p-3 ${
                      won
                        ? "border-[var(--sodium)] bg-[var(--fog-2)]"
                        : "border-[var(--fog-4)] bg-[var(--fog-2)]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--mist)]">
                        Tab {a.volunteerId === "harshit" ? "1" : "2"}:{" "}
                        {volunteerName(a.volunteerId)} on #{raceResult.bundleId}
                      </span>
                      <span
                        className={`rounded-none px-2 py-0.5 font-mono text-[11px] font-semibold ${
                          won
                            ? "bg-[var(--sodium)] text-[var(--sky)]"
                            : "bg-[var(--fog-3)] text-[var(--mist)]"
                        }`}
                      >
                        {a.status} {won ? "OK" : "Conflict"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--mist-2)]">{a.detail}</p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Manifest Table (Desktop) & Rows (Mobile) */}
        <div className="overflow-hidden rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)]">
          {loading ? (
            <div className="divide-y divide-[var(--fog-3)]">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-4 px-5 py-4"
                >
                  <div className="h-4 w-48 animate-pulse rounded-none bg-[var(--fog-2)]" />
                  <div className="h-4 w-28 animate-pulse rounded-none bg-[var(--fog-2)]" />
                  <div className="h-8 w-24 animate-pulse rounded-none bg-[var(--fog-2)]" />
                </div>
              ))}
            </div>
          ) : bundles.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[var(--mist)]">
                {loadError ? "Could not load bundles" : "No bundles yet"}
              </p>
              <p className="mt-1 text-xs text-[var(--mist-2)]">
                {loadError ??
                  "Reset the demo to restore the 8 seed bundles."}
              </p>
              {loadError ? (
                retryButton
              ) : (
                <button
                  type="button"
                  onClick={() => void handleResetDemo()}
                  className="btn-tactile mt-4 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-3 py-1.5 text-xs font-medium text-[var(--mist)] hover:bg-[var(--fog-2)]"
                >
                  Reset demo
                </button>
              )}
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm font-medium text-[var(--mist)]">
                No bundles in {zoneFilter}
              </p>
              <p className="mt-1 text-xs text-[var(--mist-2)]">
                Switch back to All zones to see remaining supply bundles.
              </p>
              <button
                type="button"
                onClick={() => setZoneFilter("All")}
                className="mt-4 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-3 py-1.5 text-xs font-medium text-[var(--mist)] hover:bg-[var(--fog-2)]"
              >
                Show all zones
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--fog-3)] bg-[var(--fog-2)] text-xs font-medium text-[var(--mist-2)]">
                    <th className="hidden px-4 py-2.5 sm:table-cell">Bundle</th>
                    <th className="px-4 py-2.5">Supplies</th>
                    <th className="hidden px-4 py-2.5 sm:table-cell">Pickup point</th>
                    <th className="hidden px-4 py-2.5 sm:table-cell">Zone</th>
                    <th className="hidden px-4 py-2.5 sm:table-cell">Status</th>
                    <th className="hidden px-4 py-2.5 sm:table-cell">Holder / Lease</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fog-3)] text-sm">
                  {filtered.map((bundle) => {
                    const isMine = bundle.claimedBy === volunteerId;
                    const isBusy = busyId === bundle.id;
                    const badge = STATUS_BADGE[bundle.status];
                    const holderInfo =
                          bundle.status === "AVAILABLE" ? (
                            <span className="text-[var(--mist-3)]">Unassigned</span>
                          ) : bundle.status === "LOCKED" ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-medium text-[var(--mist)]">
                                {isMine
                                  ? "You"
                                  : volunteerName(bundle.claimedBy)}
                              </span>
                              <span className="tabular-nums text-[var(--sodium)]">
                                ({formatRemaining(bundle.claimExpiresAt, now)})
                              </span>
                            </div>
                          ) : (
                            <div>
                              <span className="font-medium text-[var(--mist)]">
                                {isMine
                                  ? "You"
                                  : volunteerName(bundle.claimedBy)}
                              </span>
                              {bundle.targetShelterId && (
                                <span className="block text-[var(--mist-2)]">
                                  {bundle.status === "DELIVERED"
                                    ? "at "
                                    : "→ "}
                                  {shelterName(bundle.targetShelterId)}
                                </span>
                              )}
                            </div>
                          );

                    return (
                      <tr
                        key={bundle.id}
                        className="transition-colors duration-150 hover:bg-[var(--fog-2)]"
                      >
                        <td className="hidden whitespace-nowrap px-4 py-3.5 font-mono text-xs font-medium text-[var(--mist-2)] sm:table-cell">
                          #{bundle.id}
                        </td>

                        <td className="px-4 py-3.5 font-medium text-[var(--mist)]">
                          {bundle.items}
                          {/* Below sm the hidden columns fold into this cell. */}
                          <div className="mt-1 space-y-1.5 text-xs font-normal text-[var(--mist-2)] sm:hidden">
                            <p>
                              <span className="font-mono">#{bundle.id}</span> ·{" "}
                              {bundle.pointName}
                            </p>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-none border px-2 py-0.5 font-medium ${badge.pill}`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${badge.dot}`}
                              />
                              {badge.label}
                            </span>
                            {bundle.status !== "AVAILABLE" && holderInfo}
                          </div>
                        </td>

                        <td className="hidden px-4 py-3.5 text-[var(--mist-2)] sm:table-cell">
                          <span className="inline-flex items-center gap-1.5">
                            <PinIcon />
                            <span>{bundle.pointName}</span>
                          </span>
                        </td>

                        <td className="hidden whitespace-nowrap px-4 py-3.5 text-xs text-[var(--mist-2)] sm:table-cell">
                          {bundle.zone}
                        </td>

                        <td className="hidden whitespace-nowrap px-4 py-3.5 sm:table-cell">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-0.5 text-xs font-medium ${badge.pill}`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${badge.dot}`}
                            />
                            {badge.label}
                          </span>
                        </td>

                        <td className="hidden whitespace-nowrap px-4 py-3.5 text-xs text-[var(--mist-2)] sm:table-cell">
                          {holderInfo}
                        </td>

                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          {bundle.status === "AVAILABLE" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleClaim(bundle)}
                              className="btn-tactile inline-flex items-center justify-center rounded-none bg-[var(--sodium)] px-3 py-1.5 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
                            >
                              {isBusy
                                ? "Locking..."
                                : `Claim as ${activeVolunteer?.name ?? volunteerId}`}
                            </button>
                          )}

                          {bundle.status === "LOCKED" && isMine && (
                            <div className="inline-flex flex-wrap items-center justify-end gap-2">
                              <select
                                aria-label={`Destination shelter for bundle ${bundle.id}`}
                                value={
                                  targetChoice[bundle.id] ??
                                  bundle.targetShelterId ??
                                  ""
                                }
                                onChange={(e) =>
                                  setTargetChoice((prev) => ({
                                    ...prev,
                                    [bundle.id]: e.target.value,
                                  }))
                                }
                                className="max-w-40 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-2 py-1.5 text-xs text-[var(--mist)]"
                              >
                                <option value="">Neediest shelter</option>
                                {shelters.map((s) => (
                                  <option key={s.id} value={s.id}>
                                    {s.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirm(bundle)}
                                className="btn-tactile rounded-none bg-[var(--sodium)] px-3 py-1.5 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
                              >
                                {isBusy ? "Saving..." : "Confirm pickup"}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRelease(bundle)}
                                className="btn-tactile rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] px-2.5 py-1.5 text-xs font-medium text-[var(--mist-2)] hover:border-[var(--fog-4)] hover:text-[var(--mist)] disabled:opacity-50"
                              >
                                Release
                              </button>
                            </div>
                          )}

                          {bundle.status === "LOCKED" && !isMine && (
                            <span className="inline-flex items-center gap-1 text-xs text-[var(--mist-3)]">
                              <LockIcon />
                              Locked
                            </span>
                          )}

                          {bundle.status === "PICKED_UP" &&
                            (isMine && bundle.targetShelterId ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeliver(bundle)}
                                className="btn-tactile rounded-none bg-[var(--sodium)] px-3 py-1.5 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
                              >
                                {isBusy ? "Delivering..." : "Deliver"}
                              </button>
                            ) : (
                              <span className="text-xs font-medium text-[var(--sodium)]">
                                En route
                              </span>
                            ))}

                          {bundle.status === "DELIVERED" && (
                            <span className="text-xs text-[var(--mist-2)]">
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

        {/* Shelter Stock & Shortage Monitor */}
        <section className="mt-10">
          <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg kohra-display font-extrabold tracking-[-0.02em] text-[var(--mist)]">
                Shelter stock monitor
              </h2>
              <p className="mt-0.5 text-sm text-[var(--mist-2)]">
                Live inventory vs minimum thresholds across Delhi shelters
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)]">
            {loading ? (
              <div className="divide-y divide-[var(--fog-3)]">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="h-4 w-44 animate-pulse rounded-none bg-[var(--fog-2)]" />
                    <div className="h-4 w-24 animate-pulse rounded-none bg-[var(--fog-2)]" />
                    <div className="h-8 w-24 animate-pulse rounded-none bg-[var(--fog-2)]" />
                  </div>
                ))}
              </div>
            ) : shelters.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-[var(--mist)]">
                  {loadError ? "Could not load shelters" : "No shelters yet"}
                </p>
                <p className="mt-1 text-xs text-[var(--mist-2)]">
                  {loadError ?? "Reset the demo to restore the 4 seed shelters."}
                </p>
                {loadError && retryButton}
              </div>
            ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--fog-3)] bg-[var(--fog-2)] text-xs font-medium text-[var(--mist-2)]">
                    <th className="px-2.5 sm:px-4 py-2.5">Shelter</th>
                    <th className="hidden px-2.5 sm:px-4 py-2.5 sm:table-cell">Zone</th>
                    <th className="px-2.5 sm:px-4 py-2.5">Blankets</th>
                    <th className="px-2.5 sm:px-4 py-2.5">Jackets</th>
                    <th className="px-2.5 sm:px-4 py-2.5">Kids wear</th>
                    <th className="hidden px-2.5 sm:px-4 py-2.5 sm:table-cell">Status</th>
                    <th className="hidden px-4 py-2.5 text-right sm:table-cell">Demo control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fog-3)] text-sm">
                  {shelters.map((shelter) => {
                    const lowBlankets =
                      shelter.stock.blankets < shelter.threshold.blankets;
                    const lowJackets =
                      shelter.stock.jackets < shelter.threshold.jackets;
                    const lowKids =
                      shelter.stock.kidsWear < shelter.threshold.kidsWear;
                    const hasShortage = lowBlankets || lowJackets || lowKids;
                    const isBusy = busyShelterId === shelter.id;
                    const control = hasShortage ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRestock(shelter)}
                              className="btn-tactile rounded-none bg-[var(--sodium)] px-3 py-1.5 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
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
                              className="btn-tactile rounded-none border border-[var(--fog-4)] bg-[var(--fog-2)] px-3 py-1.5 text-xs font-medium text-[var(--mist)] hover:bg-[var(--fog-3)] disabled:opacity-50"
                            >
                              {isBusy ? "Updating..." : "Trigger shortage"}
                            </button>
                          );

                    return (
                      <tr
                        key={shelter.id}
                        className="transition-colors duration-150 hover:bg-[var(--fog-2)]"
                      >
                        <td className="px-2.5 sm:px-4 py-3.5 font-medium text-[var(--mist)]">
                          {shelter.name}
                          <div className="mt-2 sm:hidden">{control}</div>
                        </td>
                        <td className="hidden whitespace-nowrap px-2.5 sm:px-4 py-3.5 text-xs text-[var(--mist-2)] sm:table-cell">
                          {shelter.zone}
                        </td>
                        <td className="whitespace-nowrap px-2.5 sm:px-4 py-3.5 font-mono text-xs tabular-nums">
                          <span
                            className={
                              lowBlankets
                                ? "font-semibold text-[var(--mist)]"
                                : "text-[var(--mist)]"
                            }
                          >
                            {shelter.stock.blankets}
                          </span>
                          <span className="text-[var(--mist-3)]">
                            {" "}
                            / {shelter.threshold.blankets}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 sm:px-4 py-3.5 font-mono text-xs tabular-nums">
                          <span
                            className={
                              lowJackets
                                ? "font-semibold text-[var(--mist)]"
                                : "text-[var(--mist)]"
                            }
                          >
                            {shelter.stock.jackets}
                          </span>
                          <span className="text-[var(--mist-3)]">
                            {" "}
                            / {shelter.threshold.jackets}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-2.5 sm:px-4 py-3.5 font-mono text-xs tabular-nums">
                          <span
                            className={
                              lowKids
                                ? "font-semibold text-[var(--mist)]"
                                : "text-[var(--mist)]"
                            }
                          >
                            {shelter.stock.kidsWear}
                          </span>
                          <span className="text-[var(--mist-3)]">
                            {" "}
                            / {shelter.threshold.kidsWear}
                          </span>
                        </td>
                        <td className="hidden whitespace-nowrap px-2.5 sm:px-4 py-3.5 sm:table-cell">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-none border px-2.5 py-0.5 text-xs font-medium ${
                              hasShortage
                                ? "border-[var(--fog-4)] bg-[var(--fog-2)] text-[var(--mist)]"
                                : "border-[var(--sodium)] bg-[var(--fog-2)] text-[var(--sodium)]"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                hasShortage ? "bg-[var(--fog-3)]" : "bg-[var(--sodium)]"
                              }`}
                            />
                            {hasShortage ? "Shortage" : "Stocked"}
                          </span>
                        </td>
                        <td className="hidden whitespace-nowrap px-4 py-3.5 text-right sm:table-cell">
                          {control}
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

        {/* Remora Memory & Dispatch Agent */}
        <section className="mt-10 grid gap-6 lg:grid-cols-12">
          {/* Volunteer Check-in + Ask Dispatch */}
          <div className="space-y-6 lg:col-span-7">
            <div className="rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] p-5">
              <h2 className="text-base kohra-display font-extrabold tracking-[-0.01em] text-[var(--mist)]">
                Volunteer check-in
              </h2>
              <p className="mt-0.5 text-xs text-[var(--mist-2)]">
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
                  className="flex-1 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-3 py-2 text-sm text-[var(--mist)] placeholder:text-[var(--mist-3)] focus:border-[var(--sodium)] focus:bg-white focus:outline-none"
                />
                <select
                  aria-label="Availability tonight"
                  value={checkinAvailable ? "yes" : "no"}
                  onChange={(e) => setCheckinAvailable(e.target.value === "yes")}
                  className="rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-2.5 py-2 text-xs text-[var(--mist)]"
                >
                  <option value="yes">Available</option>
                  <option value="no">Not available</option>
                </select>
                <button
                  type="submit"
                  disabled={submittingCheckin || !checkinNote.trim()}
                  className="btn-tactile rounded-none bg-[var(--sodium)] px-4 py-2 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
                >
                  {submittingCheckin ? "Saving..." : "Save check-in"}
                </button>
              </form>

              {checkins.length > 0 && (
                <ul className="mt-4 divide-y divide-[var(--fog-3)] border-t border-[var(--fog-3)]">
                  {checkins.map((entry, idx) => (
                    <li
                      key={`${entry.volunteerId}-${entry.serverTime}-${idx}`}
                      className="flex items-start justify-between gap-3 py-2.5 text-xs"
                    >
                      <div>
                        <span className="font-medium text-[var(--mist)]">
                          {volunteerName(entry.volunteerId)}:
                        </span>{" "}
                        <span className="text-[var(--mist-2)]">{entry.note}</span>
                        {entry.available === false && (
                          <span className="ml-1.5 font-medium text-[var(--mist)]">
                            (not available, skipped by matching)
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 rounded-none border border-[var(--fog-3)] bg-[var(--fog-2)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--mist-2)]">
                        {entry.remoraIngested ? "Remora" : "Stored"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] p-5">
              <h2 className="text-base kohra-display font-extrabold tracking-[-0.01em] text-[var(--mist)]">
                Ask dispatch
              </h2>
              <p className="mt-0.5 text-xs text-[var(--mist-2)]">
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
                  className="flex-1 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] px-3 py-2 text-sm text-[var(--mist)] focus:border-[var(--sodium)] focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={asking}
                  className="btn-tactile rounded-none bg-[var(--sodium)] px-4 py-2 text-xs font-medium text-[var(--sky)] hover:brightness-110 disabled:bg-[var(--fog-3)] disabled:text-[var(--mist-2)]"
                >
                  {asking ? "Checking..." : "Ask dispatch"}
                </button>
              </form>

              {askResult && (
                <div className="mt-4 rounded-none border border-[var(--fog-3)] bg-[var(--sky)] p-3.5">
                  <p className="text-sm font-medium text-[var(--mist)]">
                    {askResult.recommendation}
                  </p>
                  {askResult.remoraContext && (
                    <p className="mt-1.5 text-xs text-[var(--mist-2)]">
                      Context used: {askResult.remoraContext}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Dispatch Alert Log */}
          <div className="rounded-none border border-[var(--fog-3)] bg-[var(--fog-1)] p-5 lg:col-span-5">
            <h2 className="text-base kohra-display font-extrabold tracking-[-0.01em] text-[var(--mist)]">
              Shortage dispatch log
            </h2>
            <p className="mt-0.5 text-xs text-[var(--mist-2)]">
              Shows who was matched and alerted via Amazon SNS when a shelter
              crossed below threshold.
            </p>

            {dispatchLog.length === 0 ? (
              <div className="mt-4 rounded-none border border-dashed border-[var(--fog-3)] bg-[var(--sky)]/60 px-4 py-8 text-center text-xs text-[var(--mist-2)]">
                No shortage alerts triggered yet. Click{" "}
                <strong className="font-medium text-[var(--mist)]">
                  Trigger shortage
                </strong>{" "}
                on any shelter above to run matching and dispatch.
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {dispatchLog.map((entry, idx) => (
                  <li
                    key={`${entry.volunteerId}-${entry.timestamp}-${idx}`}
                    className="rounded-none border border-[var(--fog-3)] bg-[var(--sky)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--mist)]">
                        {entry.shelterName}
                      </span>
                      <span
                        className={`rounded-none border px-2 py-0.5 font-mono text-[11px] font-medium ${
                          entry.snsPublished
                            ? "border-[var(--sodium)] bg-[var(--fog-2)] text-[var(--sodium)]"
                            : "border-[var(--fog-3)] bg-[var(--fog-1)] text-[var(--mist-2)]"
                        }`}
                      >
                        {entry.snsPublished ? "SNS Sent" : "Simulated"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--mist)]">
                      Matched{" "}
                      <span className="font-semibold">
                        {entry.volunteerName}
                      </span>{" "}
                      ({entry.vehicle})
                    </p>
                    <p className="mt-1 text-xs text-[var(--mist-2)]">{entry.reason}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
