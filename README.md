<div align="center">

# 🧣 Blanket Run

### Winter relief & shelter supply coordinator

*No double-claims. No stale needs. No manual dispatch. Reroutes while the driver is on the road.*

<img src="assets/aws/api-gateway.png" width="48" alt="Amazon API Gateway" title="Amazon API Gateway">&nbsp;&nbsp;
<img src="assets/aws/lambda.png" width="48" alt="AWS Lambda" title="AWS Lambda">&nbsp;&nbsp;
<img src="assets/aws/dynamodb.png" width="48" alt="Amazon DynamoDB" title="Amazon DynamoDB">&nbsp;&nbsp;
<img src="assets/aws/eventbridge.png" width="48" alt="Amazon EventBridge" title="Amazon EventBridge">&nbsp;&nbsp;
<img src="assets/aws/sns.png" width="48" alt="Amazon SNS" title="Amazon SNS">

![AWS Serverless](https://img.shields.io/badge/AWS-Serverless-FF9900?style=for-the-badge)
![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)

### [🌐 Live demo → main.dp221kandjuwk.amplifyapp.com/dispatch](https://main.dp221kandjuwk.amplifyapp.com/dispatch/)

**Team The Astra** · Prasanna & Harshit · **WeMakeDevs AWS Winter Hacks** (Dec 17–20, 2026)

<a href="https://main.dp221kandjuwk.amplifyapp.com/dispatch/"><img src="assets/dispatch.png" width="900" alt="Blanket Run dispatch page: bundle manifest with claim buttons, 2-tab claim race simulator and shelter stock monitor"></a>

</div>

---

## ❄️ The problem

During winter cold waves, volunteer groups move blankets, jackets and warm supplies between collection points and night shelters. Coordination breaks down in three ways:

| | Failure | What happens |
|:-:|---|---|
| 🚗🚗 | **Double-claims** | Two volunteers see the same bundle and both drive out to pick it up. |
| 📉 | **Stale shelter needs** | A shelter's demand changes mid-route and volunteers arrive with the wrong items. |
| 🗂️ | **Manual dispatch** | Coordinators have to remember who has a car or a bike, which zone they cover, and when they're free. |

## 🔥 How Blanket Run solves it

<table>
<tr>
<td width="72" align="center"><img src="assets/aws/dynamodb.png" width="48" alt="DynamoDB"></td>
<td><b>Atomic claim</b>: a DynamoDB conditional write (<code>attribute_not_exists(claimedBy) AND #status = :available</code>). If two claims race, one gets <code>200 OK</code> and the other gets <code>409 Conflict</code>.</td>
</tr>
<tr>
<td align="center"><img src="assets/aws/eventbridge.png" width="48" alt="EventBridge"></td>
<td><b>Claim lease</b>: a claim sets <code>claimExpiresAt = now + 45m</code>. An EventBridge cron (every 5 min) runs <code>SweepExpiredClaimsLambda</code>, which resets unconfirmed bundles to <code>AVAILABLE</code>.</td>
</tr>
<tr>
<td align="center"><img src="assets/aws/sns.png" width="48" alt="SNS"></td>
<td><b>Live shortages</b>: shelters update stock via <code>ShelterUpdateLambda</code>. Shortages are detected per item. If no driver already on the road can help, SNS emails the best-matched volunteer.</td>
</tr>
<tr>
<td align="center">🔀</td>
<td><b>Mid-route reroute</b>: when a shelter runs short of an item, a driver who is already carrying it to a shelter that isn't short gets a <code>rerouteOffer</code> with the reason. The driver accepts or declines; nobody is rerouted automatically. Accepting changes the target in one conditional write. Declining falls back to the SNS match.</td>
</tr>
<tr>
<td align="center">📦</td>
<td><b>Delivery that counts once</b>: <code>POST /bundles/{id}/deliver</code> is one DynamoDB <code>TransactWriteItems</code>. It marks the bundle <code>DELIVERED</code> and adds its contents to the shelter's stock. Delivering again returns <code>409</code> and adds nothing.</td>
</tr>
<tr>
<td align="center">🗺️</td>
<td><b>Real road routes</b>: a route Lambda calls Amazon Location <code>CalculateRoutes</code> with its own IAM role and caches the result in DynamoDB.</td>
</tr>
<tr>
<td align="center">🧠</td>
<td><b>Memory-backed dispatch</b>: Remora stores each volunteer's vehicle, zone and schedule. On a shortage, the agent combines DynamoDB stock with <code>remora.context()</code> to pick the best volunteer.</td>
</tr>
</table>

## 🏗️ Architecture

```mermaid
flowchart LR
    UI["🖥️ Next.js Dashboard<br/>Volunteers & Shelters"] --> APIGW["API Gateway"]
    APIGW --> CLAIM["λ Atomic Claim & CRUD"]
    APIGW --> SHELTER["λ Shelter Stock Updates<br/>& Reroute Offers"]
    APIGW --> ROUTE["λ Route"]
    ROUTE --> LOC["🗺️ Amazon Location<br/>CalculateRoutes"]
    ROUTE --> DDB
    CLAIM --> DDB[("DynamoDB<br/>conditional writes")]
    SHELTER --> DDB
    EB["⏰ EventBridge<br/>every 5 min"] --> SWEEP["λ Lease Expiry &<br/>Shortage Engine"]
    SWEEP --> DDB
    SWEEP --> REMORA["🧠 Remora<br/>volunteer & shelter memory"]
    SWEEP --> SNS["📣 SNS<br/>shortage & dispatch alerts"]

    classDef aws fill:#FF9900,stroke:#232F3E,color:#232F3E,font-weight:bold
    classDef app fill:#232F3E,stroke:#FF9900,color:#fff
    classDef mem fill:#7B61FF,stroke:#232F3E,color:#fff
    class APIGW,CLAIM,SHELTER,ROUTE,LOC,DDB,EB,SWEEP,SNS aws
    class UI app
    class REMORA mem
```

### ⚔️ The claim race

```mermaid
sequenceDiagram
    participant V1 as 🙋 Volunteer 1
    participant V2 as 🙋 Volunteer 2
    participant L as λ Claim Lambda
    participant D as DynamoDB
    par Concurrent claim
        V1->>L: POST /bundles/101/claim
    and
        V2->>L: POST /bundles/101/claim
    end
    L->>D: UpdateItem (status == AVAILABLE)
    D-->>L: ✅ Success
    L-->>V1: 200 OK (locked 45m)
    L->>D: UpdateItem (status == AVAILABLE)
    D-->>L: ❌ ConditionalCheckFailedException
    L-->>V2: 409 Conflict (already claimed)
```

## 🧰 Tech stack

| Layer | Tech |
|---|---|
| <img src="assets/aws/api-gateway.png" width="20"> **API** | Amazon API Gateway |
| <img src="assets/aws/lambda.png" width="20"> **Compute** | AWS Lambda (Node.js / TypeScript) |
| <img src="assets/aws/dynamodb.png" width="20"> **Database & locking** | Amazon DynamoDB (`ConditionExpression` atomic locks) |
| <img src="assets/aws/eventbridge.png" width="20"> **Scheduling** | Amazon EventBridge |
| <img src="assets/aws/sns.png" width="20"> **Alerts** | Amazon SNS |
| 🗺️ **Routes & maps** | Amazon Location Service (Routes API from Lambda; Maps API with a referer-restricted browser key), MapLibre GL |
| 🌐 **Hosting** | AWS Amplify Hosting (manual deploy of a static export) |
| 🏗️ **IaC** | Terraform, state in Amazon S3 |
| 🧠 **Memory** | Remora (`@ai-remora/sdk`, using `ingest()` and `context()`) |
| 🖥️ **Frontend** | Next.js, TypeScript, Tailwind CSS |

## ✨ Features

- **📦 Live Bundle Claim Board.** Bundle cards with live status (`AVAILABLE`, `LOCKED · 44m left`, `DELIVERED`) and a **Simulate 2-Tab Race** demo.
- **🏠 Shelter Stock & Shortage Monitor.** A live inventory table (blankets, jackets, kids' wear) with a **Trigger Mid-Route Shortage** button.
- **🚚 Deliver and reroute.** A destination picker at pickup, a **Deliver** button, and a reroute offer showing old shelter → new shelter, the item and the reason, with **Accept** / **Decline**.
- **🙋 Availability.** Check-ins carry an explicit `available` true/false, and matching never picks an unavailable volunteer.
- **🤖 Dispatch Agent + Remora Memory Panel.** Natural check-ins (*"Got a car today, covering South Delhi after 7 PM"*), personalized SNS alerts, and a Q&A box (*"Where am I needed most right now?"*).

## ✅ Verified on the live API (Dec 18, 2026)

Run against the deployed API in `ap-southeast-2` after `POST /admin/reset`:

| Check | Result |
|---|---|
| 20 parallel claims on bundle 101 | 1× `200`, 19× `409` |
| Harshit claims 101 for Kashmere Gate Shelter #4, confirms pickup | `200`, `200` (`PICKED_UP`, target `s3`) |
| Yamuna Pushta blankets set to 6 | `200`, new shortage `blankets`, reroute offer on 101: s3 → s2 |
| Accept the offer | `200`, target now `s2`, offer cleared |
| Deliver to Yamuna Pushta | `200`, blankets **6 → 46** |
| Deliver again | `409 WRONG_STATUS`, blankets stay **46** |
| Decline an offer (fresh run) | `200`, target stays `s3`, offer cleared, SNS publish succeeded for the matched volunteer |
| Accept after declining | `409 NO_OFFER` |
| Route 101 → s3 (real road route) | `200`, 467 points, 15.0 km, 26 min; second call `cached: true` |

## 👥 Team split

| Role | Owns |
|---|---|
| ⚙️ **Backend & AWS infra** | DynamoDB tables, claim + lease Lambdas, EventBridge + SNS, Remora integration |
| 🎨 **Frontend & demo** | Next.js UI, race demo controls, architecture diagram, 3-minute demo video |

## 🚀 Getting started

### 1. Build and test backend Lambdas
```bash
cd backend
npm install
npm test        # node:test suite against an in-memory DynamoDB fake
npm run build   # get-route also bundles @aws-sdk/client-geo-routes; the rest keep the AWS SDK external
```

### 2. Deploy AWS infrastructure (Terraform)
```bash
cd ../infra
cp backend.hcl.example backend.hcl   # set your S3 state bucket
# Optional: create terraform.tfvars with alert_emails, remora_api_key, lease_minutes = "2"
terraform init -backend-config=backend.hcl
terraform apply
```
Note the printed `api_url` output, then seed DynamoDB:
```bash
cd ../backend
TABLE_NAME=BlanketRun AWS_REGION=ap-southeast-2 npm run seed
```

### 3. Run the frontend
```bash
cd ../frontend
npm install
echo "NEXT_PUBLIC_API_URL=<api_url>" > .env.local   # or skip this for local mock mode
echo "NEXT_PUBLIC_LOCATION_API_KEY=<key>" >> .env.local   # optional: the map. Key command in docs/MAP-SPIKE.md
npm run dev
```
Open `http://localhost:3000` (landing page + interactive isometric lock cutaway) and `http://localhost:3000/dispatch` (live dispatch manifest, 2-tab race simulator, shelter stock monitor, and Remora dispatch).

### 4. Verify the atomic claim race
```bash
cd backend
API_URL=<api_url> BUNDLE_ID=101 npm run test:race
# Expected: 1x 200 OK, 19x 409 Conflict
```

### 5. Deploy the frontend (Amplify Hosting)
```bash
frontend/scripts/deploy.sh   # static export → Amplify manual deploy, prints the live URL
```

## 🤖 AI coding tools we used

<!-- Harshit: list the AI coding tools here. -->

---

<div align="center">

Built with ❤️ to keep people warm this winter <br> <sub>AWS service icons © Amazon Web Services, from <a href="https://github.com/awslabs/aws-icons-for-plantuml">awslabs/aws-icons-for-plantuml</a></sub>

</div>
