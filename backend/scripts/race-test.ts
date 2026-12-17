// Phase 1 race test: fires 20 parallel claims at one bundle and asserts 1x 200 and 19x 409.
// Run: API_URL=https://xxxx.execute-api.ap-southeast-2.amazonaws.com BUNDLE_ID=101 npm run test:race
const apiUrl = (process.env.API_URL ?? process.argv[2] ?? "").replace(/\/+$/, "");
const bundleId = process.env.BUNDLE_ID ?? process.argv[3] ?? "101";

if (!apiUrl) {
  throw new Error("Set API_URL env var or pass it as the first argument");
}

const TOTAL = 20;

async function main() {
  const requests = Array.from({ length: TOTAL }, (_, idx) => {
    const volunteerId = `race_vol_${String(idx + 1).padStart(2, "0")}`;
    return fetch(`${apiUrl}/bundles/${encodeURIComponent(bundleId)}/claim`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ volunteerId }),
    }).then(async (res) => ({
      volunteerId,
      status: res.status,
      body: await res.json().catch(() => null),
    }));
  });

  const results = await Promise.all(requests);
  const okCount = results.filter((r) => r.status === 200).length;
  const conflictCount = results.filter((r) => r.status === 409).length;
  const other = results.filter((r) => r.status !== 200 && r.status !== 409);

  console.log(`Race results on bundle ${bundleId}: ${okCount}x 200, ${conflictCount}x 409`);
  if (other.length > 0) {
    console.error("Unexpected responses:", other);
  }

  if (okCount !== 1 || conflictCount !== TOTAL - 1) {
    throw new Error(
      `Race test failed: expected 1x 200 and ${TOTAL - 1}x 409, got ${okCount}x 200 and ${conflictCount}x 409`,
    );
  }

  const winner = results.find((r) => r.status === 200);
  console.log(`✅ Race test passed! Winner: ${winner?.volunteerId}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
