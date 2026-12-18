You are working on Blanket Run, our entry for the WeMakeDevs AWS Winter Hacks. Read docs/PROJECT.md and docs/PLAN.md first, then the actual code. If the docs and code disagree, trust the code and tell me.

GOAL
Solve the second half of the problem: a shelter's needs change while a volunteer is already driving. Build delivery, then rerouting, then a 3D Delhi map that shows the reroute.

RULES
- Before editing, show me a short plan with the files you will change and any conflicts you found. Wait for my OK.
- Work one phase at a time. After each phase, run the type check, build and relevant tests, summarise the result, and stop.
- Never run terraform apply, frontend/scripts/deploy.sh, git push, or any AWS command that changes resources without asking me. Show terraform plan first.
- Never print, log or commit keys, tfvars or Terraform state.
- Make small commits with honest messages. Never rewrite git history or change commit dates.
- Follow existing patterns: one handler per Lambda, the locals.functions map in lambda.tf, shared code in src/lib, and the mock in frontend/src/lib/api.ts kept in step with the backend.
- Keep existing API responses backward compatible. The 20-way race test must still give exactly 1x200 and 19x409.
- Do not add auth, live GPS, turn-by-turn directions, 3D terrain, Three.js or a full redesign.
- Check current AWS docs for API names and parameters. Do not guess.

PHASE 1: DELIVERY
1. Add optional targetShelterId to bundles, accepted by claim or confirm. If it is missing at pickup, the server picks the neediest shelter that the bundle's items can help.
2. Add POST /bundles/{id}/deliver with {volunteerId, shelterId}.
   - Use one TransactWriteItems call to set the bundle to DELIVERED and increase the shelter's stock by the bundle's contents.
   - Require PICKED_UP, claimedBy = volunteerId, and targetShelterId = shelterId. Otherwise return 409.
   - Delivering twice must never add stock twice.
   - Inspect the real items/qty format first. If it cannot map cleanly to blankets, jackets and kidsWear, propose the smallest seed change.
3. Let a claim also succeed when the bundle is LOCKED but claimExpiresAt < now, using a single conditional write. Make sure a concurrent sweep cannot undo the new claim.
4. Add a Deliver button, and test double delivery, wrong volunteer and expired-lease claims.

PHASE 2: REROUTE
1. Detect shortages per item, not by the number of items below threshold.
2. On a new shortage, look at PICKED_UP bundles before alerting someone new. A bundle qualifies if it has the missing item, is going to another shelter, has no pending offer, and its current shelter is not short of that item.
3. Save a rerouteOffer on the best bundle: from, to, reason, createdAt. Never reroute a driver automatically.
4. Add POST /bundles/{id}/reroute with {volunteerId, accept}. Accepting updates targetShelterId and clears the offer in one conditional write. Declining clears the offer and runs the existing SNS volunteer match.
5. If no bundle qualifies, keep the current SNS flow.
6. Add an explicit available true/false field to volunteer check-ins. Never match unavailable volunteers, whatever their note says.
7. Show the offer clearly on /dispatch with its reason and Accept/Decline buttons.
8. Make the demo repeatable after /admin/reset: Harshit picks up a bundle for Kashmere Gate Shelter #4, Yamuna Pushta runs short, he accepts the reroute, delivers, and stock rises. Adjust seed data if needed.

PHASE 3: MAP, ONLY AFTER PHASE 2 WORKS
1. Start with a small spike: prove that one Amazon Location map and one CalculateRoutes call work for Delhi in ap-southeast-2. If the account blocks either, stop and tell me.
2. Add lat/lng to hubs and shelters in the seed data. Mark any coordinate you are unsure of for me to check.
3. Add a route Lambda that returns the route line, distance and ETA.
   - Give only that Lambda permission for CalculateRoutes.
   - Cache routes in DynamoDB, and check that existing table scans ignore these new items.
   - The build leaves the AWS SDK external. Confirm the geo-routes client exists in the Lambda runtime, or bundle it for this function.
4. Build a lazy-loaded client component with maplibre-gl:
   - Standard style, color-scheme=Dark, political-view=IND, buildings=Buildings3D
   - center [77.209, 28.6139], zoom 11, minZoom 9.5, pitch 55, bearing -15
   - maxBounds [[76.8, 28.35], [77.6, 28.95]]
   - coordinates are always [lng, lat]
5. Show hubs and shelters as lamps. Shelters that are short flicker. Active routes glow amber. On reroute, the old line dims and the new one draws with its reason and ETA.
6. Move the vehicle marker along the route in the browser and label it "Simulated position".
7. Read the browser key from NEXT_PUBLIC_LOCATION_API_KEY. It must be read-only for maps and restricted to our Amplify domain and localhost. If our Terraform provider cannot create it, give me the AWS CLI command.
8. If the map or route fails, the board must still work fully. Respect reduced motion.

PHASE 4: POLISH
1. Use skeletons while loading, never "0 available". Add empty and error states with a retry button.
2. Check /dispatch at 375px wide.
3. Apply the Kohra colours and fonts from frontend/DESIGN.md to /dispatch without changing its layout.
4. Update README.md, docs/PROJECT.md and docs/DEMO-SCRIPT.md to match what actually works. Include the AWS services used and leave a section for me to list our AI coding tools.

Start now: read the project, then give me the plan for Phase 1 only, plus any risks you see in the later phases.