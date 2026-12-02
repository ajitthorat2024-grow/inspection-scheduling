export type DistrictId = "huntersville" | "charlotte" | "matthews" | "pineville" | "steelecreek";

export interface District {
  id: DistrictId;
  name: string;
}

export const DISTRICT_LABELS: Record<DistrictId, string> = {
  huntersville: "Huntersville",
  charlotte: "Charlotte",
  matthews: "Matthews",
  pineville: "Pineville",
  steelecreek: "Steele Creek",
};
