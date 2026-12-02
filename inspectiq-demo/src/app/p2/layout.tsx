import type { Metadata } from "next";
import type { ReactNode } from "react";
import { P2Shell } from "@/features/p2/P2Shell";

export const metadata: Metadata = {
  title: "P2 Scheduling Agent · InspectIQ",
  description: "Foundry Inspection Scheduling Agent POC — proposals for supervisor review only. Does not update Accela.",
};

export default function P2Layout({ children }: { children: ReactNode }) {
  return <P2Shell>{children}</P2Shell>;
}
