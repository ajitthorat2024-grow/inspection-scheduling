export type P2ReasoningEffort = "low" | "medium" | "high";

export interface P2FoundryConfig {
  projectEndpoint: string;
  modelDeployment: string;
  reasoningEffort: P2ReasoningEffort;
}

export type P2FoundryConfigResult = { ok: true; config: P2FoundryConfig } | { ok: false; missing: string[] };

/**
 * Reads Foundry settings from the environment (.env.local). Authentication is
 * Entra ID (DefaultAzureCredential, e.g. `az login`) — no key is read here.
 */
export function readP2FoundryConfig(env: NodeJS.ProcessEnv = process.env): P2FoundryConfigResult {
  const projectEndpoint = env.AZURE_AI_PROJECT_ENDPOINT?.trim() ?? "";
  const modelDeployment = env.AZURE_AI_MODEL_DEPLOYMENT_NAME?.trim() ?? "";
  const missing = [
    ...(projectEndpoint ? [] : ["AZURE_AI_PROJECT_ENDPOINT"]),
    ...(modelDeployment ? [] : ["AZURE_AI_MODEL_DEPLOYMENT_NAME"]),
  ];
  if (missing.length) return { ok: false, missing };

  const effort = env.P2_AGENT_REASONING_EFFORT?.trim().toLowerCase();
  const reasoningEffort: P2ReasoningEffort = effort === "low" || effort === "high" ? effort : "medium";
  return { ok: true, config: { projectEndpoint, modelDeployment, reasoningEffort } };
}
