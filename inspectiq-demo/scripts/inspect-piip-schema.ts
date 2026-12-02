/**
 * Read-only reconnaissance of the shared "piip" Cosmos DB database — lists
 * every container's name, partition key, and one sample document's field
 * names (never values, to avoid printing anything sensitive like real
 * applicant/inspector login data).
 *
 * Run this yourself, in your own terminal (not through Claude):
 *   cd inspectiq-demo
 *   npx tsx --env-file=.env.local scripts/inspect-piip-schema.ts
 *
 * Paste the output back so the "permittable" (or equivalent) container's
 * real schema can be matched exactly when wiring up inspection-result
 * writes by permit number.
 */
import { CosmosClient } from "@azure/cosmos";

async function main() {
  const endpoint = process.env.COSMOS_DB_ENDPOINT;
  const key = process.env.COSMOS_DB_KEY;
  if (!endpoint || !key) {
    throw new Error("Set COSMOS_DB_ENDPOINT/COSMOS_DB_KEY (run with --env-file=.env.local).");
  }

  const client = new CosmosClient({ endpoint, key });
  const database = client.database("piip");

  const { resources: containers } = await database.containers.readAll().fetchAll();

  for (const c of containers) {
    const container = database.container(c.id);
    const { resources: sample } = await container.items.query("SELECT TOP 1 * FROM c").fetchAll();
    console.log(`\nContainer: ${c.id}`);
    console.log(`  Partition key: ${c.partitionKey?.paths?.join(", ")}`);
    console.log(`  Sample document field names: ${sample[0] ? Object.keys(sample[0]).join(", ") : "(container is empty)"}`);
  }
}

main().catch((err) => {
  console.error("Failed:", err);
  process.exit(1);
});
