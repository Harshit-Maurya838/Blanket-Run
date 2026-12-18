import Link from "next/link";
import { Bricolage_Grotesque } from "next/font/google";
import { ClaimRace } from "@/components/ClaimRace";
import { LeaseLamps } from "@/components/LeaseLamps";
import { RoadLine } from "@/components/RoadLine";
import { ShelterShortage } from "@/components/ShelterShortage";
import { RevealText } from "@/components/ui/reveal-text";

const display = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-display",
  axes: ["wdth", "opsz"],
});


function Fog({ className = "" }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} aria-hidden="true">
      <svg className="kohra-drift-slow absolute bottom-0 left-0 h-[70%] w-[200%]" viewBox="0 0 2000 400" preserveAspectRatio="none">
        <path d="M0 140 C 180 90, 320 170, 520 130 S 860 70, 1000 140 S 1180 90, 1520 130 S 1860 70, 2000 140 V400 H0Z" fill="var(--fog-1)" />
      </svg>
      <svg className="kohra-drift absolute bottom-0 left-0 h-[48%] w-[200%]" viewBox="0 0 2000 400" preserveAspectRatio="none">
        <path d="M0 170 C 220 120, 380 210, 600 160 S 880 110, 1000 170 S 1220 120, 1600 160 S 1880 110, 2000 170 V400 H0Z" fill="var(--fog-2)" />
      </svg>
      <svg className="kohra-drift-near absolute bottom-0 left-0 h-[20%] w-[200%]" viewBox="0 0 2000 400" preserveAspectRatio="none">
        <path d="M0 200 C 260 140, 420 250, 700 190 S 900 150, 1000 200 S 1260 140, 1700 190 S 1900 150, 2000 200 V400 H0Z" fill="var(--fog-3)" />
      </svg>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className={`kohra ${display.variable} min-h-screen`}>
      {/* First viewport: the race under one lamp */}
      <section className="relative isolate flex min-h-[min(100svh,980px)] flex-col overflow-hidden">
        <Fog className="-z-10" />

        <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <span className="kohra-display text-xl font-extrabold tracking-[-0.02em]">
            Blanket Run
          </span>
          <nav className="flex items-center gap-6 text-sm">
            <a href="#how" className="kohra-link hidden sm:inline">
              How it works
            </a>
            <Link href="/dispatch" className="kohra-button px-4 py-2 font-semibold">
              Open dispatch board
            </Link>
          </nav>
        </header>

        <div className="mx-auto grid w-full max-w-7xl flex-1 items-center gap-4 px-5 pb-10 sm:gap-10 sm:px-8 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-5">
            <RevealText as="h1" delay={0.1} className="kohra-display text-[clamp(3rem,7.2vw,6rem)] font-extrabold leading-[0.92] tracking-[-0.035em]">
              One bundle.
              <br />
              One lamp.
              <br />
              <span className="text-[var(--sodium)]">One volunteer.</span>
            </RevealText>
            <p className="mt-4 max-w-[44ch] text-base sm:mt-6 sm:text-lg leading-relaxed text-[var(--mist-2)]">
              On Delhi&apos;s coldest nights, volunteers carry blankets and
              jackets from collection hubs to night shelters. Blanket Run makes
              sure each bundle has exactly one driver, lets go of stale claims
              on its own, and calls the right volunteer when a shelter runs low.
            </p>
          </div>

          <div className="lg:col-span-7">
            <ClaimRace />
          </div>
        </div>

        {/* The road: hub to shelter */}
        <div className="relative mx-auto mb-[8vh] w-full max-w-7xl px-5 sm:px-8">
          <div className="-ml-3 h-[3px] w-[calc(100%+0.75rem)] bg-[var(--fog-4)] lg:ml-0 lg:w-full" />
          <div className="absolute left-2 top-0 h-[calc(100%+8vh)] w-[3px] bg-[var(--fog-4)] lg:left-8" aria-hidden="true" />
          <div className="mt-2 flex justify-between gap-4 text-xs text-[var(--mist-2)] lg:pl-4">
            <span>Hauz Khas Collection Hub</span>
            <span className="text-right">AIIMS Night Shelter</span>
          </div>
        </div>
      </section>

      {/* One road from the hub down to the shelter; the marker travels with the scroll */}
      <div className="relative">
      <div className="kohra-road pointer-events-none absolute inset-y-0" aria-hidden="true">
        <RoadLine />
        <span className="sticky top-1/2 block h-4 w-4 -translate-x-[6.5px] rounded-full bg-[var(--sodium)]" />
      </div>

      {/* The condition */}
      <section id="how" className="bg-[var(--fog-3)]">
        <div className="mx-auto grid max-w-7xl gap-8 pl-9 pr-5 py-20 sm:pl-12 sm:pr-8 lg:grid-cols-12 lg:py-28 lg:pl-20">
          <RevealText as="h2" scroll className="kohra-display text-4xl font-extrabold leading-[1] tracking-[-0.03em] sm:text-5xl lg:col-span-5">
            Two people reach for it. The database picks one.
          </RevealText>
          <div className="lg:col-span-6 lg:col-start-7">
            <p className="max-w-[60ch] text-lg leading-relaxed text-[var(--mist-2)]">
              A claim is a single DynamoDB write that only succeeds while the
              bundle is still free. However close together two claims land, one
              gets <span className="font-mono text-[var(--mist)]">200 OK</span>{" "}
              and the other gets{" "}
              <span className="font-mono text-[var(--mist)]">409 Conflict</span>.
              No WhatsApp thread, no two cars at Hauz Khas.
            </p>
            <pre className="mt-8 overflow-x-auto bg-[var(--sky)] px-5 py-4 font-mono text-sm leading-relaxed text-[var(--mist)]">
              <span className="text-[var(--mist-2)]">ConditionExpression</span>
              {"\n"}attribute_not_exists(claimedBy){"\n"}AND #status = :available
            </pre>
          </div>
        </div>
      </section>

      {/* The lease */}
      <section className="relative isolate overflow-hidden">
        <div className="mx-auto grid max-w-7xl gap-12 pl-9 pr-5 py-20 sm:pl-12 sm:pr-8 lg:grid-cols-12 lg:py-28 lg:pl-20">
          <div className="lg:col-span-5">
            <RevealText as="h2" scroll className="kohra-display text-4xl font-extrabold leading-[1] tracking-[-0.03em] sm:text-5xl">
              A claim burns for 45 minutes.
            </RevealText>
            <p className="mt-5 max-w-[48ch] text-lg leading-relaxed text-[var(--mist-2)]">
              The lease is timed by the server, not the volunteer&apos;s phone.
              If nobody confirms pickup, an EventBridge sweep every five minutes
              puts the bundle back to Available, so blankets never sit
              stranded under a claim someone forgot.
            </p>
          </div>
          <div className="self-end lg:col-span-7">
            <LeaseLamps />
            <p className="mt-6 text-sm text-[var(--mist-2)]">
              Sped up here: one lamp is one minute, and each one goes out in a
              second.
            </p>
          </div>
        </div>
      </section>

      {/* The shortage and the alert */}
      <section className="bg-[var(--fog-1)]">
        <div className="mx-auto max-w-7xl pl-9 pr-5 py-20 sm:pl-12 sm:pr-8 lg:py-28 lg:pl-20">
          <RevealText as="h2" scroll className="kohra-display max-w-[18ch] text-4xl font-extrabold leading-[1] tracking-[-0.03em] sm:text-5xl">
            When a shelter goes dark, the right volunteer hears first.
          </RevealText>

          <ShelterShortage />
        </div>
      </section>

      </div>

      {/* Close: the road arrives at the shelter */}
      <section className="relative bg-[var(--sodium)] text-[var(--sky)]">
        <span className="kohra-road absolute top-0 h-16" aria-hidden="true">
          <span className="absolute inset-y-0 left-0 w-[3px] bg-[var(--sky)]" />
          <span className="absolute bottom-0 left-0 h-4 w-4 -translate-x-[6.5px] rounded-full bg-[var(--sky)]" />
        </span>
        <div className="mx-auto flex max-w-7xl flex-col gap-8 pl-9 pr-5 pt-24 pb-20 sm:pl-12 sm:pr-8 lg:flex-row lg:items-end lg:justify-between lg:py-24 lg:pl-20 lg:pt-28">
          <div>
            <RevealText as="h2" scroll className="kohra-display max-w-[16ch] text-5xl font-extrabold leading-[0.95] tracking-[-0.035em] sm:text-6xl">
              Claim a bundle. Let a lease run out. Trigger a shortage.
            </RevealText>
            <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-[#3a2508]">
              The dispatch board runs on the live AWS backend: the bundle
              manifest, shelter stock, Remora check-ins and the dispatch log.
            </p>
          </div>
          <Link
            href="/dispatch"
            className="kohra-button-dark shrink-0 px-7 py-4 text-base font-semibold"
          >
            Open dispatch board
          </Link>
        </div>
      </section>

      <footer className="bg-[var(--sky)]">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-5 py-6 text-sm text-[var(--mist-2)] sm:flex-row sm:px-8">
          <span>Team The Astra · Prasanna &amp; Harshit</span>
          <span>WeMakeDevs AWS Winter Hacks 2026</span>
        </div>
      </footer>
    </div>
  );
}
