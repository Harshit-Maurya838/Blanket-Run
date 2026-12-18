---
name: Blanket Run
description: Atomic bundle claims, timed leases and matched dispatch for Delhi winter relief.
colors:
  sky: "#1b2330"
  sky-deep: "#10161f"
  fog-1: "#222c38"
  fog-2: "#2a3440"
  fog-3: "#3c4754"
  fog-4: "#5b6570"
  sodium: "#f39a2b"
  sodium-bright: "#ffad48"
  sodium-ink: "#3a2508"
  mist: "#e9ecee"
  mist-2: "#b4bcc4"
  mist-3: "#8e98a3"
typography:
  display:
    fontFamily: "Bricolage Grotesque, Geist, sans-serif"
    fontSize: "clamp(3rem, 7.2vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.035em"
    fontVariation: "\"wdth\" 80"
  headline:
    fontFamily: "Bricolage Grotesque, Geist, sans-serif"
    fontSize: "3rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.03em"
    fontVariation: "\"wdth\" 80"
  title:
    fontFamily: "Bricolage Grotesque, Geist, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    letterSpacing: "-0.02em"
    fontVariation: "\"wdth\" 80"
  body:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.625
  label:
    fontFamily: "Geist, -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
  code:
    fontFamily: "Geist Mono, ui-monospace, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.625
rounded:
  none: "0px"
  full: "999px"
spacing:
  gutter: "20px"
  gutter-wide: "32px"
  section: "80px"
  section-wide: "112px"
components:
  button-primary:
    backgroundColor: "{colors.sodium}"
    textColor: "{colors.sky}"
    rounded: "{rounded.none}"
    padding: "14px 24px"
  button-primary-hover:
    backgroundColor: "{colors.sodium-bright}"
  button-primary-disabled:
    backgroundColor: "{colors.fog-3}"
    textColor: "{colors.mist-2}"
  button-primary-compact:
    backgroundColor: "{colors.sodium}"
    textColor: "{colors.sky}"
    rounded: "{rounded.none}"
    padding: "8px 16px"
  button-dark:
    backgroundColor: "{colors.sky}"
    textColor: "{colors.mist}"
    rounded: "{rounded.none}"
    padding: "16px 28px"
  button-dark-hover:
    backgroundColor: "{colors.sky-deep}"
  bundle-tag:
    backgroundColor: "{colors.fog-3}"
    textColor: "{colors.mist}"
    rounded: "{rounded.none}"
    padding: "8px 12px"
  bundle-tag-lit:
    backgroundColor: "{colors.sky}"
    textColor: "{colors.mist}"
  code-panel:
    backgroundColor: "{colors.sky}"
    textColor: "{colors.mist}"
    typography: "{typography.code}"
    rounded: "{rounded.none}"
    padding: "24px"
  lease-tick:
    backgroundColor: "{colors.fog-3}"
    rounded: "{rounded.none}"
    height: "96px"
  lease-tick-lit:
    backgroundColor: "{colors.sodium}"
---

# Design System: Blanket Run

## Overview

**Creative North Star: "Kohra: sodium lamps in Delhi winter fog"**

A Delhi winter night. Night-slate sky sits over stacked bands of flat fog, and every meaningful thing gets one pool of sodium light. The system is one-bit: a thing is unlit (a fog tint) or lit (sodium amber). A claim lights exactly one lamp, and a lapsed lease or a shelter running short goes dark. Depth comes from flat planes of colour stacked like a theatre set, never from blur, glow or gradient.

Density is low and the scale is large. A heavy, condensed display face carries short declaratives, quiet Geist body copy explains the mechanism, and real data (status codes, condition expressions, alert text) appears in mono on sky panels. One road line runs down the page from the collection hub to the shelter, and the amber closing band is where it arrives.

**Scope: two live systems.** Kohra is the world of the homepage (`/`) only, scoped under the `.kohra` root class. The `/dispatch` board still runs on the incumbent system: a warm grey ground (#f6f6f3), white surfaces, a burnt-orange accent (#d9480f), Geist only, rounded cards (8–12px) and green/rose/blue status pills. Its tokens are the `:root` custom properties at the top of `src/app/globals.css`, plus hex values hard-coded in `BundleBoard.tsx`. **Unresolved:** whether /dispatch gets restyled into Kohra. Until someone decides, new homepage-style surfaces use Kohra and changes to /dispatch keep its incumbent look. Don't blend the two on one surface.

**Key Characteristics:**
- One-bit state: unlit fog tint or lit sodium. Nothing else carries status.
- Flat, stacked fog planes. No blur, glow or gradient anywhere.
- Square corners. Round shapes appear only as lamp points and road markers.
- One continuous road line organises the page vertically.
- Lamps ignite fast and dim slowly. Fog drifts, and the drift stops under reduced motion.
- Scroll motion (GSAP ScrollTrigger) acts out the story and adds no decoration:
  - The road lights sodium behind the travelling marker, scrubbed to the scroll (`RoadLine`).
  - Headlines rise line by line out of a mask with `expo.out`: the hero on load, each section when it enters (`ui/reveal-text`, adapted from 21st.dev).
  - Yamuna Pushta's stock rolls 24 → 6 and its lamp goes dark when the shortage section enters, then the alert prints line by line (`ShelterShortage`).
  - Counts roll like an odometer (Hairline `number-roll`).
  - All of it is skipped under reduced motion, which shows the final state.

## Colors

Cold blue-slate neutrals in tight steps, with one hot sodium amber that means "lit".

### Primary
- **Sodium Amber** (sodium): the only accent. It is the lit state of a lamp cone, lamp pool, lamp head and lease tick, the third line of the hero headline, the winning `200 OK`, the "now" marker, the road marker, and the whole closing band. Text selection and focus rings also use it.
- **Bright Sodium** (sodium-bright): hover state of the primary button only.
- **Sodium Ink** (sodium-ink): body copy set on the amber band, where sky would be too heavy for running text (6.5:1).

### Neutral
- **Night Slate** (sky): the page ground, the furthest plane. Also used for code and alert panels, the lit bundle tag, text and controls on the amber band, and the footer.
- **Deep Slate** (sky-deep): hover state of the dark button only.
- **Far Fog** (fog-1): the most distant fog plane, and the ground of the shortage section.
- **Mid Fog** (fog-2): the middle drifting fog plane.
- **Near Fog** (fog-3): the nearest fog plane and the ground of the condition section. It is also the unlit fill (lamp pool, lamp head, lease tick, bundle tag, dot), table rules and the disabled button.
- **Lamp Iron** (fog-4): structure. It colours lamp posts, the 3px road line, the ring on unlit dots and the scrollbar thumb.
- **Fog White** (mist): primary text and headlines.
- **Haze** (mist-2): secondary text such as body paragraphs, captions, road labels, nav links and zone names.
- **Faded** (mist-3): text that has lost, like the losing racer and the 409 outcome. It reaches 4.8:1 on sky and is cleared for sky only.

### Named Rules
**The One-Bit Rule.** State is either unlit (a fog tint) or lit (sodium). Kohra has no green, red or blue status colours. Faded text (mist-3) means "lost", not a third hue.

**The Sodium Field Rule.** Amber either fills a whole flat region (the lit pool, the closing band) or marks a single lit point. Keep lit points to about three per view. Amber is light, not decoration.

## Typography

**Display Font:** Bricolage Grotesque, condensed through the `wdth` axis at 80 (with Geist as fallback)
**Body Font:** Geist (with -apple-system, BlinkMacSystemFont, sans-serif)
**Label/Mono Font:** Geist Mono, for status codes, IDs, condition expressions, alert text and lease counters

**Character:** A heavy, narrow grotesque that reads like signage seen through fog, set tight. Plain Geist does the explaining underneath.

### Hierarchy
- **Display** (800, clamp(3rem, 7.2vw, 6rem), 0.92): the hero headline only. Its last line is sodium.
- **Headline** (800, 2.25rem on mobile and 3rem from sm, 1.0): section headlines, written as short declarative sentences and held to about 18ch. The closing band steps up to 3–3.75rem at 0.95.
- **Title** (800, 1.25rem): the wordmark.
- **Body** (400, 1.125rem, 1.625): section explanations in haze, 44–60ch.
- **Label** (400–600, 0.75–0.875rem): captions, road labels, racer details and table zones.
- **Code** (mono, 0.875rem): `200 OK`, `409 Conflict`, condition expressions and alert bodies, always in tabular numerals.

### Named Rules
**The Tight Signage Rule.** Display and headline type is always weight 800, `wdth` 80, with negative tracking (-0.02 to -0.035em) and leading at or below 1.0. Never use the display face for body copy.

## Layout

The content sits in an 80rem container with 20px gutters (32px from sm). The hero fills the first viewport (min(100svh, 980px)): a 5-column headline block and a 7-column race block on a 12-column grid from lg, stacked below that. A horizontal road crosses the lower third of the hero with the hub label at one end and the shelter label at the other. From the hub end, a vertical 3px road runs down through every following section at the container's content edge, with a sticky sodium marker that travels with the scroll. It stops at a sky end-stop inside the amber band. Section copy is inset from the road (36px, 48px from sm, 80px from lg) so it never crosses the line.

Sections run full-bleed, and their grounds alternate between fog planes: near fog, sky, far fog, then the amber band. Vertical padding is 80px (112px from lg). Sections are separated by changes of ground, never by rules or cards.

**The One Road Rule.** One 3px fog-4 line (the road) runs from hub to shelter through the whole page. Don't add a second line, per-section top rules or stepper dots.

## Elevation & Depth

Depth comes from flat tonal planes, not shadows. The hero stacks three drifting fog silhouettes (far, mid, near) over sky, and each later section takes one of those tints as its ground. Nothing has a drop shadow. The only box-shadow in the world is a 2px inset ring that outlines an unlit dot (`inset 0 0 0 2px fog-4`), and the ring drops away when the dot lights.

**The Flat Fog Rule.** Fog is drawn as flat colour silhouettes that drift (60s, 90s and 160s linear loops). It never blurs, glows or fades through a gradient. Under prefers-reduced-motion, the drift stops.

## Shapes

Corners are square (0px) on buttons, tags, panels, lease ticks and sections. Round shapes (999px) are reserved for light: shelter dots (10px) and road markers (16px). The lamp is built from flat rectangles plus a trapezoid cone and an elliptical pool. The 45-tick lease is one unbroken row of tall thin bars with 3–6px gaps.

## Components

### Buttons
Flat, square and solid. They press in slightly.
- **Shape:** square corners (0px).
- **Primary:** sodium fill with sky text, weight 600. The race button uses 14px 24px and goes full width on mobile. The nav button is a compact 8px 16px.
- **Hover / Focus:** hover brightens to sodium-bright over 150ms. Focus is a 2px sodium outline offset 3px, and the outline turns sky on the amber band. Active scales to 0.97 over 160ms, with the scale removed under reduced motion.
- **Disabled:** near-fog fill with haze text and a progress cursor, while a request is in flight.
- **Dark:** sky fill with mist text, 16px 28px. It is the only button on the amber band. On hover it goes to sky-deep.

### Navigation
The wordmark (title) sits left. On the right are a haze text link that brightens to mist with an underline on hover (4px offset) and the compact primary button. The text link hides below sm.

### Bundle Tag
A square near-fog label that hangs in the lamp pool. It holds a mono ID, a semibold item line and a small location line. When lit it switches to sky on mist, so it reads against the amber pool.

### Code and Alert Panels
Sky blocks inside fog sections, 24px padding (32px from sm), mono text in mist. The panel's label line is haze, and only the alert headline line is sodium.

### Shelter Stock Table
Rows separated by near-fog rules. Each row has a lamp dot (lit means stocked, unlit means short), a semibold name with a zone line underneath, and mono tabular counts. A short row dims its name to haze and gets a screen-reader "(below minimum)".

### Signature: The Lamp and the Race
An SVG street lamp hangs over the bundle tag. A claim race fires two real requests. On a win, the cone, pool and head ignite to sodium in 260ms and the winning `200 OK` shows in sodium. The losing racer fades to mist-3 with `409 Conflict`. Once the bundle is handed back, everything dims over 1400ms. Outcomes fade in over 300ms inside a polite live region.

### Signature: Lease Lamps
A row of 45 unbroken ticks, one per lease minute. Remaining minutes are lit sodium and spent ones fall to near fog over 700ms. A mono sodium "now" label sits above the current tick. When the row empties, the readout says the bundle was swept back to Available, in sodium.

## Do's and Don'ts

### Do:
- **Do** scope Kohra under the `.kohra` root and use its custom properties (`--sky`, `--fog-1`…`--fog-4`, `--sodium`, `--mist`, `--mist-2`, `--mist-3`). Don't hard-code their hex values.
- **Do** show state as lit or unlit: sodium for lit, a fog tint for unlit. Ignite in 260ms and dim in 1400ms, both on ease-out.
- **Do** set headlines in Bricolage Grotesque, weight 800, `wdth` 80, with tight negative tracking.
- **Do** separate sections by changing the ground between fog planes, and keep copy inset clear of the road line.
- **Do** put real system output (status codes, condition expressions, alert text) in mono on sky panels.
- **Do** stop all fog drift and press-scale under prefers-reduced-motion.

### Don't:
- **Don't** add status colours beyond sodium and the fog tints (no green, red or blue) inside Kohra.
- **Don't** blur, glow or gradient the fog, and don't put drop shadows on anything.
- **Don't** round buttons, tags, panels or sections. Round shapes are only for lamp points and road markers.
- **Don't** draw a second road, section-top rules or stepper dots. There is one road.
- **Do** keep mist-3 (#8e98a3) for faded text only; it holds about 4.7:1 on far fog and 5.3:1 on sky.
- **Don't** mix Kohra tokens into /dispatch, or /dispatch's warm grey, orange and rounded cards into Kohra, until the restyle decision is made.
