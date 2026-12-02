/**
 * Which model runtime the single P2 Scheduling Agent runs on, and the Claude
 * (Microsoft Foundry) settings. The GPT runtime's settings stay in
 * foundry-config.ts, unchanged, so it remains available as a fallback by
 * setting P2_AGENT_RUNTIME=foundry-openai.
 */

type Env = Record<string, string | undefined>;

export type P2AgentRuntime = "claude" | "foundry-openai";

/** Defaults to the GPT runtime unless P2_AGENT_RUNTIME=claude, so an unset value never changes behaviour. */
export function readP2AgentRuntime(env: Env = process.env): P2AgentRuntime {
  return env.P2_AGENT_RUNTIME?.trim().toLowerCase() === "claude" ? "claude" : "foundry-openai";
}

export type P2ClaudeEffort = "low" | "medium" | "high" | "xhigh" | "max";

export interface P2ClaudeConfig {
  /** Foundry resource name, as in https://{resource}.services.ai.azure.com/anthropic/. */
  resource: string;
  /** Claude deployment name in that resource, sent as the request's `model`. */
  deployment: string;
  effort: P2ClaudeEffort;
}

export type P2ClaudeConfigResult = { ok: true; config: P2ClaudeConfig } | { ok: false; missing: string[] };

/** Resource name from a Foundry project endpoint (https://{resource}.services.ai.azure.com/api/projects/...). */
export function resourceFromProjectEndpoint(endpoint: string | undefined): string | null {
  if (!endpoint) return null;
  try {
    const host = new URL(endpoint).hostname;
    const match = /^([^.]+)\.services\.ai\.azure\.com$/i.exec(host);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/**
 * Claude settings. Authentication is Entra ID (DefaultAzureCredential, e.g.
 * `az login`) — no API key is read. The resource defaults to the one in
 * AZURE_AI_PROJECT_ENDPOINT, so only the deployment name must be set.
 */
export function readP2ClaudeConfig(env: Env = process.env): P2ClaudeConfigResult {
  const resource = env.ANTHROPIC_FOUNDRY_RESOURCE?.trim() || resourceFromProjectEndpoint(env.AZURE_AI_PROJECT_ENDPOINT) || "";
  const deployment = env.P2_CLAUDE_MODEL_DEPLOYMENT?.trim() ?? "";
  const missing = [
    ...(resource ? [] : ["ANTHROPIC_FOUNDRY_RESOURCE (or AZURE_AI_PROJECT_ENDPOINT)"]),
    ...(deployment ? [] : ["P2_CLAUDE_MODEL_DEPLOYMENT"]),
  ];
  if (missing.length) return { ok: false, missing };

  const raw = env.P2_CLAUDE_EFFORT?.trim().toLowerCase();
  const effort: P2ClaudeEffort =
    raw === "low" || raw === "medium" || raw === "xhigh" || raw === "max" ? raw : "high";
  return { ok: true, config: { resource, deployment, effort } };
}
