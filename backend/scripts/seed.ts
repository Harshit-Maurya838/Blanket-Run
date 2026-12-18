// Phase 1 seed script: populates 8 bundles, 4 shelters, and 3 volunteers in DynamoDB.
// Run: TABLE_NAME=BlanketRun AWS_REGION=ap-southeast-2 npm run seed
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../src/lib/db.ts";
import { createSeedItems } from "../src/lib/seed-data.ts";

async function main() {
  const { bundles, shelters, volunteers } = createSeedItems();
  const allItems = [...bundles, ...shelters, ...volunteers];
  for (const item of allItems) {
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: item,
      }),
    );
  }
  console.log(
    `Seeded ${bundles.length} bundles, ${shelters.length} shelters, ${volunteers.length} volunteers into ${TABLE_NAME}`,
  );
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
