import type { District, DistrictId, GeoPoint } from "@/types";

export const DISTRICTS: District[] = [
  { id: "huntersville", name: "Huntersville" },
  { id: "charlotte", name: "Charlotte" },
  { id: "matthews", name: "Matthews" },
  { id: "pineville", name: "Pineville" },
  { id: "steelecreek", name: "Steele Creek" },
];

/**
 * Real Mecklenburg County, NC town-center coordinates, used as deterministic
 * base coordinates for placing synthetic inspection/inspector locations.
 * Approximate public town centers — not surveyed precision, appropriate for
 * a demo's illustrative geography.
 */
export const DISTRICT_CENTERS: Record<DistrictId, GeoPoint> = {
  huntersville: { latitude: 35.4107, longitude: -80.8428 },
  charlotte: { latitude: 35.2271, longitude: -80.8431 },
  matthews: { latitude: 35.1168, longitude: -80.7223 },
  pineville: { latitude: 35.0838, longitude: -80.8934 },
  steelecreek: { latitude: 35.145, longitude: -80.96 },
};
