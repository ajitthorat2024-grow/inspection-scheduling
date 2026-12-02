import type { DistrictId } from "@/types/district";

/**
 * Shared view-model type for anything rendered on a county map (Overview's
 * preview panel, Control Tower, Inspector Detail's route map, the recovery
 * Impact Review/Route Impact maps, and the full Map screen). relX/relY are
 * 0-1 positions within the marker's district — how that gets projected to
 * actual pixels is entirely up to the rendering component.
 */
export interface MapMarker {
  id: string;
  district: DistrictId;
  kind: "inspection" | "inspector";
  relX: number;
  relY: number;
  colorToken: string;
  shape: "circle" | "diamond";
  label: string;
}
