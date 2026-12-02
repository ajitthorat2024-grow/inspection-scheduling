import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // CLAUDE.md is this project's own authored permanent-instructions file
  // (see /CLAUDE.md); don't let Next.js inject/re-inject its own agent-rules
  // block into it.
  agentRules: false,
};

export default nextConfig;
