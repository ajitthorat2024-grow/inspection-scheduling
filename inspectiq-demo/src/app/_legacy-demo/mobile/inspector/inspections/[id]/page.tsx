import { MobileTaskScreen } from "@/features/mobile/MobileTaskScreen";

export default async function MobileInspectionTaskPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MobileTaskScreen inspectionId={id} />;
}
