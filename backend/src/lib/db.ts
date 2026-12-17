import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

const client = new DynamoDBClient({});

export const ddb = DynamoDBDocumentClient.from(client, {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

export const TABLE_NAME = process.env.TABLE_NAME ?? "BlanketRun";

export function getLeaseMs(): number {
  const minutes = Number(process.env.LEASE_MINUTES ?? "45");
  const safeMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 45;
  return safeMinutes * 60 * 1000;
}
