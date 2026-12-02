import { redirect } from "next/navigation";

/** The app opens on the P2 Scheduling Agent. The old synthetic demo screens are hidden (see _legacy-demo/README.md). */
export default function Home() {
  redirect("/p2");
}
