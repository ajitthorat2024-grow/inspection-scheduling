import { InspectorDetailScreen } from "@/features/inspectors/InspectorDetailScreen";

export default async function InspectorDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <InspectorDetailScreen inspectorId={id} />;
}
