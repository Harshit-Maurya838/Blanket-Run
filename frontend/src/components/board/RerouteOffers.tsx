"use client";

import { VOLUNTEERS } from "@/lib/mock-data";
import type { Bundle, Shelter, StockKey } from "@/lib/types";

const ITEM_LABEL: Record<StockKey, string> = {
  blankets: "Blankets",
  jackets: "Jackets",
  kidsWear: "Kids wear",
};

interface RerouteOffersProps {
  bundles: Bundle[];
  shelters: Shelter[];
  volunteerId: string;
  busyId: string | null;
  onRespond: (bundle: Bundle, accept: boolean) => void;
}

/** Pending reroute offers. Only the driver holding the bundle can answer one. */
export function RerouteOffers({
  bundles,
  shelters,
  volunteerId,
  busyId,
  onRespond,
}: RerouteOffersProps) {
  const offered = bundles.filter(
    (b) => b.status === "PICKED_UP" && b.rerouteOffer,
  );
  if (offered.length === 0) return null;

  const name = (id: string) => shelters.find((s) => s.id === id)?.name ?? id;

  return (
    <section
      aria-label="Reroute offers"
      aria-live="polite"
      className="mb-6 space-y-3"
    >
      {offered.map((bundle) => {
        const offer = bundle.rerouteOffer!;
        const isMine = bundle.claimedBy === volunteerId;
        const isBusy = busyId === bundle.id;
        const driver =
          VOLUNTEERS.find((v) => v.id === bundle.claimedBy)?.name ??
          bundle.claimedBy;

        return (
          <div
            key={`${bundle.id}-${offer.createdAt}`}
            className="notice-enter rounded-xl border border-[#f4d4a6] bg-[#fef3e2] p-4 sm:p-5"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#8a3c06]">
                  Reroute offer · Bundle #{bundle.id} ·{" "}
                  {ITEM_LABEL[offer.item]}
                </p>
                <p className="mt-1 text-sm font-semibold text-[#171714]">
                  <span className="text-[#5c5c54] line-through decoration-1">
                    {name(offer.from)}
                  </span>{" "}
                  <span aria-hidden="true">→</span>
                  <span className="sr-only">to</span> {name(offer.to)}
                </p>
                <p className="mt-1 text-xs text-[#45453e]">{offer.reason}</p>
                <p className="mt-1 text-xs text-[#5c5c54]">
                  {bundle.items} with {isMine ? "you" : driver}. Nothing
                  changes until the driver answers.
                </p>
              </div>

              {isMine ? (
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRespond(bundle, true)}
                    className="btn-tactile flex-1 rounded-lg bg-[#d9480f] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#b83b0a] disabled:opacity-50 sm:flex-none"
                  >
                    {isBusy ? "Saving..." : "Accept reroute"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onRespond(bundle, false)}
                    className="btn-tactile flex-1 rounded-lg border border-[#e2e2da] bg-white px-3 py-1.5 text-xs font-medium text-[#5c5c54] hover:border-[#c8c8be] hover:text-[#171714] disabled:opacity-50 sm:flex-none"
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <span className="shrink-0 text-xs text-[#8a3c06]">
                  Waiting for {driver}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
