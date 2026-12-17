import Link from "next/link";
import { IsometricClaimMechanism } from "@/components/IsometricClaimMechanism";

function ShieldCheckIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#d9480f]"
    >
      <path
        d="M10 2.5 16 5v4.5c0 3.9-2.55 7.25-6 8.25-3.45-1-6-4.35-6-8.25V5l6-2.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="m7.25 10.25 1.85 1.85 3.65-3.85"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#d9480f]"
    >
      <circle cx="10" cy="10" r="7.25" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 6.25V10l2.5 1.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[#d9480f]"
    >
      <path
        d="M5.5 8.5a4.5 4.5 0 1 1 9 0c0 3.25 1.25 4.75 1.75 5.25H3.75c.5-.5 1.75-2 1.75-5.25Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M8.25 15.75a1.75 1.75 0 0 0 3.5 0"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f6f6f3] text-[#171714]">
      {/* Navigation */}
      <header className="border-b border-[#e2e2da] bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#d9480f] text-white">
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
            </div>
            <span className="text-base font-semibold tracking-[-0.02em]">
              Blanket Run
            </span>
          </div>

          <nav className="flex items-center gap-5">
            <a
              href="#how-it-works"
              className="text-sm text-[#5c5c54] transition-colors hover:text-[#171714]"
            >
              How it works
            </a>
            <Link
              href="/dispatch"
              className="btn-tactile rounded-lg bg-[#d9480f] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-[#b83b0a]"
            >
              Open dispatch board
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Hero */}
        <section className="grid gap-10 border-b border-[#e2e2da] py-14 lg:grid-cols-12 lg:items-center lg:py-20">
          <div className="animate-enter-up lg:col-span-7">
            <h1 className="max-w-xl text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#171714] sm:text-5xl">
              Winter supply coordination without double-claims.
            </h1>
            <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-[#5c5c54] sm:text-lg">
              During cold waves, volunteer groups move blankets, jackets, and
              kids&apos; winter kits between Delhi collection hubs and night
              shelters. Blanket Run locks each bundle atomically, expires stale
              holds, and dispatches the nearest volunteer when shelter stock
              drops.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/dispatch"
                className="btn-tactile rounded-xl bg-[#d9480f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#b83b0a]"
              >
                Open dispatch board
              </Link>
              <a
                href="#how-it-works"
                className="btn-tactile rounded-xl border border-[#e2e2da] bg-white px-5 py-2.5 text-sm font-medium text-[#171714] hover:border-[#c8c8be] hover:bg-[#efefe9]"
              >
                Read architecture
              </a>
            </div>
          </div>

          {/* Focal Visual: Isometric Lock & Lease Mechanism */}
          <div className="animate-enter-up-delay lg:col-span-5">
            <IsometricClaimMechanism />
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="py-14 lg:py-16">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <h2 className="text-2xl font-semibold tracking-[-0.02em] text-[#171714]">
                Built for real field coordination
              </h2>
              <p className="mt-3 max-w-[46ch] text-sm leading-relaxed text-[#5c5c54]">
                WhatsApp groups break down when two cars drive to the same
                collection point or when a night shelter runs out of blankets
                mid-route. Blanket Run replaces ad-hoc messages with explicit
                state.
              </p>
              <div className="mt-6">
                <Link
                  href="/dispatch"
                  className="text-sm font-semibold text-[#d9480f] underline decoration-[#d9480f]/40 underline-offset-4 hover:decoration-[#d9480f]"
                >
                  Inspect live bundle manifest
                </Link>
              </div>
            </div>

            <div className="divide-y divide-[#e2e2da] rounded-2xl border border-[#e2e2da] bg-white lg:col-span-7">
              <div className="flex gap-4 p-5">
                <div className="mt-0.5">
                  <ShieldCheckIcon />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#171714]">
                    Atomic bundle locking
                  </h3>
                  <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-[#5c5c54]">
                    Claims execute a single DynamoDB{" "}
                    <code className="rounded bg-[#efefe9] px-1.5 py-0.5 font-mono text-xs text-[#171714]">
                      UpdateItem
                    </code>{" "}
                    checking that{" "}
                    <code className="rounded bg-[#efefe9] px-1.5 py-0.5 font-mono text-xs text-[#171714]">
                      claimedBy
                    </code>{" "}
                    does not exist. Concurrent requests resolve cleanly with one
                    lock and one conflict.
                  </p>
                </div>
              </div>

              <div className="flex gap-4 p-5">
                <div className="mt-0.5">
                  <ClockIcon />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#171714]">
                    Automatic lease expiry
                  </h3>
                  <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-[#5c5c54]">
                    Every claim carries a server-computed 45-minute lease. An
                    EventBridge schedule sweeps expired locks back to Available
                    so supplies never stay stranded.
                  </p>
                </div>
              </div>

              <div className="flex gap-4 p-5">
                <div className="mt-0.5">
                  <BellIcon />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#171714]">
                    Memory-backed shortage alerts
                  </h3>
                  <p className="mt-1 max-w-[60ch] text-sm leading-relaxed text-[#5c5c54]">
                    When a shelter drops below threshold, Remora context matches
                    volunteer vehicle and zone check-ins, then Amazon SNS
                    notifies the best-fit volunteer en route.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#e2e2da] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-2 px-4 py-5 text-xs text-[#5c5c54] sm:flex-row sm:items-center sm:px-6">
          <span>Team The Astra, WeMakeDevs AWS Winter Hacks 2026</span>
          <Link
            href="/dispatch"
            className="font-medium text-[#171714] hover:text-[#d9480f]"
          >
            Go to /dispatch
          </Link>
        </div>
      </footer>
    </div>
  );
}
