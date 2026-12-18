# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Coordinators (primary).** A person running a winter relief drive who watches the whole operation: which bundles are free or claimed, which shelters are running low, and who to send. They usually work on a laptop and may be doing this late at night during a cold wave.
- **Volunteers (equal weight on /dispatch).** People with a car, bike or free evening who claim a bundle and deliver it to a night shelter. They often use a phone in the field.
- **Hackathon judges (secondary).** They see the product through a 3-minute demo video and the public URL. Design for the real coordinator; the demo shows that product working.

## Product Purpose
Blanket Run coordinates the movement of donated winter supplies (blankets, jackets, kids' winter kits) from collection hubs to night shelters. It fixes three failures of ad-hoc coordination such as WhatsApp groups:
1. **Double-claims.** Two volunteers drive to the same bundle.
2. **Stale shelter needs.** A shelter's demand changes mid-route.
3. **Manual dispatch.** Coordinators have to remember who has a vehicle, which zone they cover, and when they are free.

Success means every bundle has one owner at a time, no bundle stays stranded under an abandoned claim, and a shelter shortage reaches the right volunteer without the coordinator stepping in.

## Positioning
Claims are atomic, not just shown on a shared list. A DynamoDB conditional write means a second claim on the same bundle gets `409 Conflict`. Each claim holds a server-timed 45-minute lease that an EventBridge sweep releases. When shelter stock drops, the system picks the volunteer using remembered context (vehicle, zone, schedule, from Remora check-ins) and alerts them through SNS. Explicit state replaces messages.

## Operating Context
- Routes: `/`, an explainer, and `/dispatch`, the working board: bundle manifest with claim buttons, a "Simulate 2-Tab Race" panel, shelter stock monitor, Remora memory/check-in panel, dispatch Q&A, dispatch log, and a demo reset.
- The board polls the API every 3 seconds. Without a live API it falls back to mock data (`src/lib`).
- Volunteer check-ins are free text such as "Got a car today, covering South Delhi after 7 PM". Remora ingest takes about 15 s, so check-in needs a visible pending state.
- Lease length is 45 minutes in production and can be set to 2 minutes for the demo (`LEASE_MINUTES`). `POST /admin/sweep` triggers the sweep by hand.
- Hosted as a static Next.js export on Amplify: https://main.dp221kandjuwk.amplifyapp.com

## Capabilities and Constraints
- Bundle states: `AVAILABLE`, `LOCKED` (claimed, lease counting down), `PICKED_UP`, `DELIVERED`. A claim that loses the race gets a 409 and the UI must say so plainly.
- Stack: Next.js 16 (static export), React 19, Tailwind v4, TypeScript. Backend: API Gateway HTTP API, Lambda (Node 22), DynamoDB single table, EventBridge, SNS, Remora.
- API calls can take up to 29 s (Lambda timeout, HTTP API caps at 30 s). Slow operations need loading states.
- SMS in India needs DLT registration, so email is the reliable alert channel.
- Open: empty, loading and error states and the mobile layout are not finished yet (PLAN.md Phase 4).

## Brand Commitments
- Name: **Blanket Run**. Team: The Astra (Prasanna & Harshit), WeMakeDevs AWS Winter Hacks, Dec 17–20, 2026.
- Setting is binding: Delhi collection hubs and night shelters, Delhi zones (e.g. South Delhi), and Indian volunteer names stay in the copy and seed data.

## Evidence on Hand
- Working deployed backend and public demo URL (above).
- Screenshot of the dispatch board: `../assets/dispatch.png`. AWS service icons: `../assets/aws/`.
- Race test passing against the deployed API (PLAN.md Phase 1).
- No real deployments with NGOs, delivery counts, partner shelters, testimonials or impact metrics exist. Do not invent any.

## Product Principles
1. **State over chatter.** Every bundle, lease and shortage is shown as explicit state, never left to be inferred from a feed.
2. **One owner at a time.** Conflicts are expected and handled cleanly. A losing claim is told so at once, with no ambiguity.
3. **Nothing stays stranded.** Time-bound holds are visible (countdowns) and expire on their own.
4. **Right person, not every person.** Alerts go to the best-matched volunteer, with the reason shown.
5. **Works on a cold night.** Coordinators on laptops and volunteers on phones in the field must both be able to act quickly.
