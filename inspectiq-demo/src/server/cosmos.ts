import "server-only";
import { CosmosClient, type Container } from "@azure/cosmos";

/**
 * InspectIQ-specific Cosmos access. Same Cosmos *account* as the root PIIP
 * project's .env, but a dedicated database (COSMOS_DB_DATABASE=inspectiq,
 * set in this app's own .env.local) so this demo's containers never sit
 * next to — or risk colliding with — the real PIIP system's applicant/
 * inspector login-account data in its own "piip" database.
 *
 * Server-only: the Cosmos key must never reach the browser bundle. Every
 * caller of this module must be a Route Handler (src/app/api/**) or other
 * server-only code, never a "use client" component.
 */

const endpoint = process.env.COSMOS_DB_ENDPOINT;
const key = process.env.COSMOS_DB_KEY;
const databaseId = process.env.COSMOS_DB_DATABASE;

export interface InspectiqContainers {
  inspectors: Container;
  inspections: Container;
  auditEvents: Container;
}

let client: CosmosClient | null = null;
let containersPromise: Promise<InspectiqContainers> | null = null;

function getClient(): CosmosClient {
  if (!endpoint || !key || !databaseId) {
    throw new Error(
      "Cosmos DB is not configured. Set COSMOS_DB_ENDPOINT, COSMOS_DB_KEY, and COSMOS_DB_DATABASE in inspectiq-demo/.env.local.",
    );
  }
  if (!client) client = new CosmosClient({ endpoint, key });
  return client;
}

async function ensureContainers(): Promise<InspectiqContainers> {
  const { database } = await getClient().databases.createIfNotExists({ id: databaseId! });
  const [{ container: inspectors }, { container: inspections }, { container: auditEvents }] = await Promise.all([
    database.containers.createIfNotExists({ id: "inspectors", partitionKey: { paths: ["/id"] } }),
    database.containers.createIfNotExists({ id: "inspections", partitionKey: { paths: ["/id"] } }),
    database.containers.createIfNotExists({ id: "auditEvents", partitionKey: { paths: ["/id"] } }),
  ]);
  return { inspectors, inspections, auditEvents };
}

/** Lazily creates (once per server process) the database/containers this
 *  demo needs, then returns cached handles to them. */
export function getInspectiqContainers(): Promise<InspectiqContainers> {
  if (!containersPromise) containersPromise = ensureContainers();
  return containersPromise;
}
