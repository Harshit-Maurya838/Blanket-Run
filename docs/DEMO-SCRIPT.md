# Blanket Run — 3-Minute Demo Video Script

Target length: **3:00** (180 seconds). Run `Reset demo` before recording so all 8 bundles and 4 shelters start clean.

---

### 1. The Problem (0:00 – 0:20)
- **Visual:** Show `/` (home page) hero and the 3D Delhi winter hub.
- **Voiceover:**
  > "During Delhi winter cold waves, volunteer groups move blankets and jackets from collection hubs to night shelters. Coordination in WhatsApp groups breaks down in three ways: two volunteers drive to the same bundle, a claim goes stale if someone gets stuck, and shelters run out of stock mid-route."

### 2. Meet Blanket Run (0:20 – 0:35)
- **Visual:** Scroll briefly past **Inside the AWS Pipeline** on `/`, then click **Open dispatch board** to enter `/dispatch` (showing the live Delhi map and manifest).
- **Voiceover:**
  > "That's why we built Blanket Run—a serverless winter relief coordinator on AWS. Every bundle gets one atomic lock, a 45-minute auto-expiring lease, and memory-backed shortage rerouting so no volunteer wastes a trip and no shelter stays cold."

### 3. Two-Tab Claim Race: `200 OK` vs `409 Conflict` (0:35 – 1:00)
- **Visual:** On `/dispatch`, use the **Simulate 2-tab claim race** panel (or two browser tabs side-by-side).
- **Action:** Fire two parallel claims on Bundle `#101` (Harshit vs Prasanna).
- **Voiceover:**
  > "Every claim executes an atomic DynamoDB `UpdateItem` with a `ConditionExpression` checking that the bundle is still `AVAILABLE`. When two volunteers race for Bundle #101 at the exact same millisecond, one gets `200 OK` with a 45-minute lease, and the other immediately gets `409 Conflict`—zero double-claims."

### 4. Lease Expiry Sweep (1:00 – 1:15)
- **Visual:** Point to the live lease countdown on `#101`, then click **Run lease sweep** (or show EventBridge `rate(5 minutes)` expiring a 2-minute demo lease).
- **Voiceover:**
  > "If a volunteer never confirms pickup, supplies don't stay stranded. An EventBridge cron runs every 5 minutes to conditionally sweep expired locks back to `AVAILABLE`, without ever touching confirmed pickups."

### 5. Mid-Route Shortage + Remora Match + SNS Alert (1:15 – 1:50)
- **Visual:**
  1. In **Volunteer check-in**, submit: *"Got a car today, covering South Delhi after 7 PM"* as Harshit.
  2. In **Shelter stock monitor**, click **Trigger shortage** on **AIIMS Night Shelter** (South Delhi).
  3. Show the **Shortage dispatch log** and the real **Amazon SNS email alert** arriving in the inbox.
- **Voiceover:**
  > "Volunteers check in with natural language—stored in Remora memory. When AIIMS Night Shelter drops below its blanket threshold, `ShelterUpdate` queries Remora and DynamoDB in parallel, matches Harshit because he has a car in South Delhi, and fires a personalized Amazon SNS alert."
- *(Optional 5s)* Click **Ask dispatch** ("Where am I needed most?") to show the ranked recommendation.

### 6. Reroute While Driving, Then Deliver (1:50 – 2:35)
Verified end to end on the live API on Dec 18 (numbers below are the real ones). Run `Reset demo` before this section if section 5 used AIIMS.
- **Visual:**
  1. As Harshit, claim `#101` (40 Wool Blankets, Hauz Khas) and confirm pickup for **Kashmere Gate Shelter #4**.
  2. Click **Trigger shortage** on **Yamuna Pushta Rain Basera**: blankets drop to 6 (threshold 20).
  3. The reroute offer appears on `#101`: *"Yamuna Pushta Rain Basera is short 14 blankets; Kashmere Gate Shelter #4 is not."* Click **Accept**.
  4. Click **Deliver**: Yamuna Pushta's blankets go **6 → 46**.
  5. *(Optional)* Deliver again to show the `409`: stock stays at 46.
- **Voiceover:**
  > "Needs change while volunteers are already driving. When Yamuna Pushta runs out of blankets, Blanket Run looks for a driver already carrying blankets to a shelter that isn't short, and offers them the reroute with the reason. Nobody is rerouted without saying yes. Delivery is one DynamoDB transaction: the bundle is marked delivered and the shelter's stock goes up together, so it can never count twice."

### 7. Architecture (2:35 – 2:50)
- **Visual:** Show the Mermaid architecture diagram in `README.md` or the AWS console resources (API Gateway, 14 Lambdas, DynamoDB `BlanketRun`, EventBridge rule, SNS topic, Amazon Location).
- **Voiceover:**
  > "Everything runs serverless on AWS in `ap-southeast-2`—provisioned with Terraform: API Gateway HTTP API, TypeScript Lambdas, single-table DynamoDB with conditional locks and transactions, EventBridge, SNS and Amazon Location for road routes, paired with Remora for volunteer memory and Next.js on the frontend."

### 8. Impact & Close (2:50 – 3:00)
- **Voiceover:**
  > "No double-claims, no stranded holds, reroutes when needs change mid-drive, and memory-backed dispatch when shelters need it most. We're Team The Astra—thanks for watching."
