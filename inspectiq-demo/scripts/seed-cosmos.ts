/**
 * One-time (idempotent) load of today's synthetic seed data into the
 * InspectIQ Cosmos containers. Run with:
 *   npx tsx --env-file=.env.local scripts/seed-cosmos.ts
 *
 * Upserts by `id`, so re-running is safe and just overwrites with the
 * current seed — this is a demo reset tool, not a migration framework.
 */
import { CosmosClient } from "@azure/cosmos";
import { INSPECTORS } from "../src/data/inspectors";
import { INSPECTIONS } from "../src/data/inspections";

// Standalone script — duplicates src/server/cosmos.ts's setup rather than
// importing it, since that module deliberately imports "server-only" (which
// throws outside a Next.js server context) as a guard against ever being
// bundled into client code.
async function connect() {
  const endpoint = process.env.COSMOS_DB_ENDPOINT;
  const key = process.env.COSMOS_DB_KEY;
  const databaseId = process.env.COSMOS_DB_DATABASE;
  if (!endpoint || !key || !databaseId) {
    throw new Error("Set COSMOS_DB_ENDPOINT, COSMOS_DB_KEY, COSMOS_DB_DATABASE (run with --env-file=.env.local).");
  }
  const client = new CosmosClient({ endpoint, key });
  const { database } = await client.databases.createIfNotExists({ id: databaseId });
  const { container: inspectors } = await database.containers.createIfNotExists({
    id: "inspectors",
    partitionKey: { paths: ["/id"] },
  });
  const { container: inspections } = await database.containers.createIfNotExists({
    id: "inspections",
    partitionKey: { paths: ["/id"] },
  });
  await database.containers.createIfNotExists({ id: "auditEvents", partitionKey: { paths: ["/id"] } });
  return { inspectors, inspections };
}

async function main() {
  const { inspectors, inspections } = await connect();

  console.log(`Seeding ${INSPECTORS.length} inspectors...`);
  for (const inspector of INSPECTORS) {
    await inspectors.items.upsert(inspector);
  }

  console.log(`Seeding ${INSPECTIONS.length} inspections...`);
  for (const inspection of INSPECTIONS) {
    await inspections.items.upsert(inspection);
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
