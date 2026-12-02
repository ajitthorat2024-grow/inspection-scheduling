import { createHash } from "node:crypto";
import { AIProjectClient } from "@azure/ai-projects";
import { DefaultAzureCredential } from "@azure/identity";
import { P2InputError } from "@/server/p2/repository-core";
import type { ExplanationModel } from "@/server/p2/explanations/explanation-service";

/**
 * The Explanation Agent on Foundry: a prompt agent with NO tools, so it can
 * only return text. Entra ID auth (az login); no key.
 *
 *   P2_EXPLANATION_MODEL_DEPLOYMENT  deployment to use (defaults to AZURE_AI_MODEL_DEPLOYMENT_NAME)
 *   P2_EXPLANATION_AGENT_NAME        Foundry agent name (default p2-explanation-agent)
 */

type Env = Record<string, string | undefined>;

export function readExplanationConfig(env: Env = process.env): { projectEndpoint: string; deployment: string; agentName: string } {
  const projectEndpoint = env.AZURE_AI_PROJECT_ENDPOINT?.trim() ?? "";
  const deployment = env.P2_EXPLANATION_MODEL_DEPLOYMENT?.trim() || env.AZURE_AI_MODEL_DEPLOYMENT_NAME?.trim() || "";
  if (!projectEndpoint || !deployment) {
    throw new P2InputError("The Explanation Agent is not configured. Set AZURE_AI_PROJECT_ENDPOINT and P2_EXPLANATION_MODEL_DEPLOYMENT (or AZURE_AI_MODEL_DEPLOYMENT_NAME).");
  }
  return { projectEndpoint, deployment, agentName: env.P2_EXPLANATION_AGENT_NAME?.trim() || "p2-explanation-agent" };
}

interface TextResponse {
  output_text?: string;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
  usage?: { input_tokens?: number; output_tokens?: number } | null;
}

function outputText(r: TextResponse): string {
  if (r.output_text) return r.output_text;
  return (r.output ?? [])
    .flatMap((o) => o.content ?? [])
    .map((c) => c.text ?? "")
    .join("");
}

const versionKey = Symbol.for("inspectiq.p2.explanationAgentVersion");
type GlobalWithVersion = typeof globalThis & { [versionKey]?: Map<string, Promise<{ name: string; version: string }>> };

export function createFoundryExplanationModel(env: Env = process.env): ExplanationModel {
  const config = readExplanationConfig(env);
  const client = new AIProjectClient(config.projectEndpoint, new DefaultAzureCredential());

  const ensureVersion = (instructions: string) => {
    const hash = createHash("sha256").update(JSON.stringify([instructions, config.deployment])).digest("hex").slice(0, 16);
    const cache = ((globalThis as GlobalWithVersion)[versionKey] ??= new Map());
    let pending = cache.get(hash);
    if (!pending) {
      pending = client.agents
        .createVersion(
          config.agentName,
          { kind: "prompt", model: config.deployment, instructions, tools: [] },
          { description: "P2 Explanation Agent (POC, read-only): explains one saved scheduling decision on supervisor request.", metadata: { definitionHash: hash } },
        )
        .then((v) => ({ name: v.name, version: v.version }));
      pending.catch(() => cache.delete(hash));
      cache.set(hash, pending);
    }
    return pending;
  };

  return {
    label: `${config.agentName} on ${config.deployment}`,
    async explain({ instructions, prompt }) {
      const agent = await ensureVersion(instructions);
      const response = (await client.getOpenAIClient().responses.create({ input: prompt } as never, {
        body: { agent_reference: { name: agent.name, version: agent.version, type: "agent_reference" } },
      })) as unknown as TextResponse;
      const text = outputText(response);
      if (!text.trim()) throw new Error("The Explanation Agent returned no text.");
      return { text, inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 };
    },
  };
}
