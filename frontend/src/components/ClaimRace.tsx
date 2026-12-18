"use client";

import { useEffect, useState } from "react";
import { claimBundle, isLiveApi, listBundles, releaseBundle } from "@/lib/api";
import { VOLUNTEERS } from "@/lib/mock-data";
import type { ApiResult, Bundle } from "@/lib/types";
import { MapPinIcon } from "@/components/icons/map-pin";

type Phase = "idle" | "racing" | "done" | "empty" | "error";
type Attempt = { volunteerId: string; res: ApiResult<{ bundle: Bundle }> };

const RACERS = ["harshit", "prasanna"] as const;

function racer(id: string) {
  return VOLUNTEERS.find((v) => v.id === id)!;
}

export function ClaimRace() {
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [released, setReleased] = useState(false);

  useEffect(() => {
    void listBundles().then((r) => {
      const open = r.data?.bundles.find((b) => b.status === "AVAILABLE");
      if (open) setBundle(open);
      else if (r.ok) setPhase("empty");
    });
  }, []);

  const fire = async () => {
    setPhase("racing");
    setReleased(false);
    setAttempts([]);
    try {
      const list = await listBundles();
      const target = list.data?.bundles.find((b) => b.status === "AVAILABLE");
      if (!target) {
        setPhase("empty");
        return;
      }
      setBundle(target);
      const results = await Promise.all(
        RACERS.map((id) => claimBundle(target.id, id)),
      );
      setAttempts(RACERS.map((id, i) => ({ volunteerId: id, res: results[i] })));
      setPhase("done");

      // The live API is shared: hand the bundle back so the next visitor can race too.
      const winner = RACERS.find((_, i) => results[i].ok);
      if (winner) {
        await new Promise((r) => setTimeout(r, 2400));
        const rel = await releaseBundle(target.id, winner);
        setReleased(true); // shortcut: if release fails the lease sweep frees it; never trap the button
        if (!rel.ok) console.warn("release failed", rel.error);
      }
    } catch {
      setPhase("error");
    }
  };

  const lit = phase === "done" && attempts.some((a) => a.res.ok) && !released;
  const winnerId = attempts.find((a) => a.res.ok)?.volunteerId;

  return (
    <div className="relative" aria-live="polite">
      {/* Lamp, cone and pool */}
      <div className="relative mx-auto h-[220px] w-full max-w-[520px] sm:h-[360px]">
        <svg
          viewBox="0 0 520 360"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
        >
          <polygon
            points="240,62 280,62 372,318 148,318"
            className="kohra-lamp-cone"
            data-lit={lit}
          />
          <ellipse
            cx="260"
            cy="318"
            rx="140"
            ry="22"
            className="kohra-lamp-pool"
            data-lit={lit}
          />
          <rect x="256" y="58" width="8" height="250" fill="var(--fog-4)" />
          <rect x="226" y="50" width="68" height="12" fill="var(--fog-4)" />
          <rect
            x="236"
            y="62"
            width="48"
            height="6"
            className="kohra-lamp-head"
            data-lit={lit}
          />
        </svg>

        {/* The bundle under the lamp */}
        <div className="absolute inset-x-0 bottom-[22px] flex justify-center sm:bottom-[52px]">
          <div
            className="kohra-tag px-3 py-2 text-center"
            data-lit={lit}
          >
            <div className="font-mono text-[13px] tabular-nums">
              #{bundle?.id ?? "101"}
            </div>
            <div className="text-sm font-semibold leading-tight">
              {bundle?.items ?? "40 Wool Blankets"}
            </div>
            <div className="inline-flex items-center gap-1 text-xs opacity-80">
              <MapPinIcon size={14} />
              {bundle?.pointName ?? "Hauz Khas Collection Hub"}
            </div>
          </div>
        </div>
      </div>

      {/* Two volunteers, two outcomes */}
      <div className="mx-auto mt-2 grid max-w-[520px] grid-cols-2 gap-6">
        {RACERS.map((id, i) => {
          const v = racer(id);
          const a = attempts.find((x) => x.volunteerId === id);
          const won = a?.res.ok;
          return (
            <div
              key={id}
              className={i === 1 ? "text-right" : ""}
              data-state={!a ? "waiting" : won ? "won" : "lost"}
            >
              <div className={`kohra-racer text-base font-semibold ${a && !won ? "text-[var(--mist-3)]" : "text-[var(--mist)]"}`}>
                {v.name}
              </div>
              <div className={`kohra-racer text-sm ${a && !won ? "text-[var(--mist-3)]" : "text-[var(--mist-2)]"}`}>
                {v.vehicle}, {v.zone}
              </div>
              <div className="mt-2 min-h-[3.25rem] text-sm">
                {a &&
                  (won ? (
                    <p className="kohra-outcome text-[var(--sodium)]">
                      <span className="font-mono font-semibold">200 OK</span>
                      <br />
                      {released ? "Lamp handed back for the next visitor" : "Lamp is theirs: 45 min lease"}
                    </p>
                  ) : (
                    <p className="kohra-outcome text-[var(--mist-3)]">
                      <span className="font-mono font-semibold">
                        {a.res.status === 409 ? "409 Conflict" : `Error ${a.res.status}`}
                      </span>
                      <br />
                      {a.res.status === 409
                        ? "Already claimed. Nobody drives out twice."
                        : (a.res.error ?? "Request failed")}
                    </p>
                  ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={() => void fire()}
          disabled={phase === "racing" || (phase === "done" && !released && Boolean(winnerId))}
          className="kohra-button w-full px-6 py-3.5 text-base font-semibold sm:w-auto"
        >
          {phase === "racing"
            ? "Both claims in flight…"
            : phase === "done" && winnerId && !released
              ? "Handing the bundle back…"
              : phase === "done"
                ? "Race again"
              : "Fire both claims at once"}
        </button>
        <p className="max-w-[46ch] text-center text-sm text-[var(--mist-2)]">
          {phase === "empty"
            ? "Every bundle is claimed right now. Reset the demo from the dispatch board, then race again."
            : phase === "error"
              ? "Couldn't reach the API. Check your connection and try again."
              : isLiveApi
                ? "Sends two real claim requests to the live AWS API in the same instant."
                : "Running on the local mock store. Deployed, this hits the live AWS API."}
        </p>
      </div>
    </div>
  );
}
