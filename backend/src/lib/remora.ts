import { RemoraClient } from "@ai-remora/sdk";

function getClient(): RemoraClient | null {
  const apiKey = process.env.REMORA_API_KEY?.trim();
  if (!apiKey) return null;
  return new RemoraClient({ apiKey });
}

export function remoraUserId(volunteerId: string): string {
  return `vol_${volunteerId}`;
}

export async function ingestCheckin(
  volunteerId: string,
  note: string,
): Promise<boolean> {
  const client = getClient();
  if (!client) return false;

  try {
    await client.ingest({
      userId: remoraUserId(volunteerId),
      sync: true,
      messages: [{ role: "user", content: note }],
    });
    return true;
  } catch (err) {
    console.warn("Remora ingest failed, continuing with DynamoDB fallback:", err);
    return false;
  }
}

export async function getVolunteerContext(
  volunteerId: string,
  query: string,
): Promise<string | null> {
  const client = getClient();
  if (!client) return null;

  try {
    const res = await client.context({
      userId: remoraUserId(volunteerId),
      query,
    });
    return res.contextText?.trim() || null;
  } catch (err) {
    console.warn("Remora context failed, continuing with DynamoDB fallback:", err);
    return null;
  }
}
