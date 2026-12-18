# Blanket Run — 3-Minute Demo Video Script

Target length: **3:00** (180 seconds). Run `Reset demo` before recording so all 8 bundles and 4 shelters start clean.

---

### 1. Problem (0:00 – 0:20)
- **Visual:** Show `/` (home page) briefly, highlighting the hero and interactive isometric lock cutaway.
- **Voiceover:**
  > "During Delhi winter cold waves, volunteer groups move blankets and jackets from collection hubs to night shelters. Coordination in group chats breaks down in three ways: two volunteers drive to the same bundle, a claim goes stale if someone gets stuck, and shelters run out of stock mid-route."

### 2. Two-Tab Claim Race: `200 OK` vs `409 Conflict` (0:20 – 1:00)
- **Visual:** Open `/dispatch` (either two browser tabs side-by-side or the **Simulate 2-tab claim race** panel).
- **Action:** Fire two parallel claims on Bundle `#101` (Harshit vs Prasanna).
- **Voiceover:**
  > "Every claim executes an atomic DynamoDB `UpdateItem` with a `ConditionExpression` checking that the bundle is still `AVAILABLE`. When two volunteers race for Bundle #101 at the exact same millisecond, one gets `200 OK` with a 45-minute lease, and the other immediately gets `409 Conflict`—zero double-claims."

### 3. Lease Expiry Sweep (1:00 – 1:20)
- **Visual:** Point to the live lease countdown on `#101`, then click **Run lease sweep** (or show EventBridge `rate(5 minutes)` expiring a 2-minute demo lease).
- **Voiceover:**
  > "If a volunteer never confirms pickup, supplies don't stay stranded. An EventBridge cron runs every 5 minutes to conditionally sweep expired locks back to `AVAILABLE`, without ever touching confirmed pickups."

### 4. Mid-Route Shortage + Remora Match + SNS Alert (1:20 – 2:20)
- **Visual:**
  1. In **Volunteer check-in**, submit: *"Got a car today, covering South Delhi after 7 PM"* as Harshit.
  2. In **Shelter stock monitor**, click **Trigger shortage** on **AIIMS Night Shelter** (South Delhi).
  3. Show the **Shortage dispatch log** and the real **Amazon SNS email alert** arriving in the inbox.
- **Voiceover:**
  > "Volunteers check in with natural language—stored in Remora memory. When AIIMS Night Shelter drops below its blanket threshold, `ShelterUpdate` queries Remora and DynamoDB in parallel, matches Harshit because he has a car in South Delhi, and fires a personalized Amazon SNS alert."
- *(Optional 5s)* Click **Ask dispatch** ("Where am I needed most?") to show the ranked recommendation.

### 5. Architecture (2:20 – 2:50)
- **Visual:** Show the Mermaid architecture diagram in `README.md` or the AWS console resources (API Gateway, 11 Lambdas, DynamoDB `BlanketRun`, EventBridge rule, SNS topic).
- **Voiceover:**
  > "Everything runs serverless on AWS in `ap-southeast-2`—provisioned with Terraform: API Gateway HTTP API, TypeScript Lambdas, single-table DynamoDB with conditional locks, EventBridge, and SNS, paired with Remora for volunteer memory and Next.js on the frontend."

### 6. Impact & Close (2:50 – 3:00)
- **Voiceover:**
  > "No double-claims, no stranded holds, and memory-backed dispatch when shelters need it most. We're Team The Astra—thanks for watching."
