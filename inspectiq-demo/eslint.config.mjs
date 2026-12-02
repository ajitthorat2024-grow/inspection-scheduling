import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Matches an import of an app-source module whether written as "@/x" or as a
// relative path ("../x", "../../src/x"), so the P2 guard can't be bypassed
// by switching import style.
const SRC = String.raw`^(?:@/|(?:\.\.?/)+(?:src/)?)`;

/**
 * P2 isolation (P2_Claude_Implementation_Prompt.md, "Remove or isolate"):
 * the P2 POC must never reach the synthetic demo's deterministic scheduling,
 * scoring, eligibility, routing, recovery, synthetic data, or its Accela /
 * email / PIIP / map integrations. Those stay in the repo, unused by P2.
 */
const P2_RESTRICTED_IMPORTS = [
  {
    regex: `${SRC}lib/(?:scheduling|scoring|eligibility|routing)(?:/|$)`,
    message: "P2 must not use the deterministic scheduling/scoring/eligibility/routing engine. The Foundry agent decides.",
  },
  {
    regex: `${SRC}(?:data|adapters)(?:/|$)`,
    message: "P2 must not use the synthetic demo data, scenario state, or mock Accela adapter.",
  },
  {
    regex: `${SRC}server/(?:cosmos|cosmos-piip|graph-mail)$`,
    message: "P2 must not use the demo's Cosmos, PIIP, or Graph email integrations.",
  },
  {
    regex: `${SRC}features/(?!p2(?:/|$))`,
    message: "P2 must not use the synthetic demo's feature modules (recovery, scenarios, map, schedule, …).",
  },
  {
    regex: `${SRC}components/(?:DemoScenariosMenu|CosmosHydrator|SyncIndicator|TopBar|AppShell|EnvironmentBadge)$`,
    message: "P2 has its own shell; do not use the demo's scenario, sync, or synthetic-data chrome.",
  },
  {
    regex: `${SRC}types(?:/(?!p2$).*)?$`,
    message: "P2 uses its own types in @/types/p2, not the synthetic demo's domain types.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: [
      "src/app/p2/**",
      "src/app/api/p2/**",
      "src/features/p2/**",
      "src/server/p2/**",
      "src/types/p2.ts",
      "scripts/import-p2-workbook.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: P2_RESTRICTED_IMPORTS }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
