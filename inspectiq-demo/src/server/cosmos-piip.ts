import "server-only";
import { CosmosClient, type Container } from "@azure/cosmos";

/**
 * Access to the shared, real "piip" Cosmos database — a different database
 * than src/server/cosmos.ts (which is scoped to InspectIQ's own isolated
 * "inspectiq" database). This module touches exactly one container
 * ("permittable") and exactly one operation: recording a completed
 * inspection's result against its real permit_number. It never creates,
 * lists, or touches any other container in "piip" (which also holds real
 * applicant/inspector login accounts).
 */

const PERMIT_CONTAINER_ID = "permittable";

const endpoint = process.env.COSMOS_DB_ENDPOINT;
const key = process.env.COSMOS_DB_KEY;

let client: CosmosClient | null = null;

function getPermitContainer(): Container {
  if (!endpoint || !key) {
    throw new Error("Cosmos DB is not configured. Set COSMOS_DB_ENDPOINT/COSMOS_DB_KEY in .env.local.");
  }
  if (!client) client = new CosmosClient({ endpoint, key });
  return client.database("piip").container(PERMIT_CONTAINER_ID);
}

export interface PermitResultUpdate {
  updated: boolean;
  documentId?: string;
}

/**
 * Finds the real "permittable" document for this permit number and sets
 * its status to the inspection outcome (Pass / PartialPass / Fail, the same
 * literal strings InspectIQ uses internally) plus the inspector's notes as
 * description.
 *
 * Not every InspectIQ inspection has a matching real PIIP permit — this
 * demo's synthetic permit numbers and PIIP's real ones are two unrelated
 * datasets, so a "not found" result (updated: false) is expected and
 * common, not an error.
 */
export async function recordPermitInspectionResult(
  permitNumber: string,
  outcome: "Pass" | "PartialPass" | "Fail",
  description: string,
): Promise<PermitResultUpdate> {
  const container = getPermitContainer();

  const { resources } = await container.items
    .query({
      query: "SELECT * FROM c WHERE c.permit_number = @permitNumber",
      parameters: [{ name: "@permitNumber", value: permitNumber }],
    })
    .fetchAll();

  if (resources.length === 0) {
    return { updated: false };
  }
  if (resources.length > 1) {
    throw new Error(
      `Multiple permittable documents share permit_number ${permitNumber} — refusing to guess which one to update.`,
    );
  }

  const existing = resources[0];
  await container.items.upsert({ ...existing, status: outcome, description });
  return { updated: true, documentId: existing.id };
}
