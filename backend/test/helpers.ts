import * as fake from "./fake-ddb.ts";
import { createSeedItems } from "../src/lib/seed-data.ts";

export { fake };

export function seed(now = Date.now()) {
  const { bundles, shelters, volunteers } = createSeedItems(now);
  fake.reset([...bundles, ...shelters, ...volunteers]);
}

/** Call an API Gateway v2 handler and return { status, body }. */
export async function call(
  handler: (...args: any[]) => any,
  id: string | undefined,
  body?: unknown,
): Promise<{ status: number; body: any }> {
  const res = await handler(
    { pathParameters: id ? { id } : undefined, body: body === undefined ? undefined : JSON.stringify(body) },
    {},
    () => {},
  );
  return { status: res.statusCode, body: JSON.parse(res.body) };
}
