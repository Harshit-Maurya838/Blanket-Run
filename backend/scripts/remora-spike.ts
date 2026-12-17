// Phase 0 spike: proves Remora ingest + context work with our key.
// Run: REMORA_API_KEY=rl_live_... npm run spike:remora
import { RemoraClient } from "@ai-remora/sdk";

const apiKey = process.env.REMORA_API_KEY;
if (!apiKey) throw new Error("Set REMORA_API_KEY");

const remora = new RemoraClient({ apiKey });
const userId = "spike_vol_harshit";

await remora.ingest({
  userId,
  sync: true,
  messages: [{ role: "user", content: "Got a car today, covering South Delhi after 7 PM." }],
});

const ctx = await remora.context({ userId, query: "Which volunteer has a car near South Delhi tonight?" });
console.log(ctx.contextText);
if (!/car/i.test(ctx.contextText)) throw new Error("Remora did not recall the check-in");
console.log("✅ Remora spike passed");
