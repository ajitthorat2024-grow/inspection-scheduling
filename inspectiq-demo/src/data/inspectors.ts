import type { Inspector } from "@/types";
import { DISTRICT_CENTERS } from "@/data/districts";
import { getInspectionsForInspector } from "@/data/inspections";

interface InspectorSeed
  extends Omit<
    Inspector,
    "assignedMinutes" | "travelMinutes" | "utilization" | "currentLocation" | "email"
  > {
  /** Deterministic per-inspector travel estimate (minutes); see README "Milestone 2 assumptions". */
  travelMinutesEstimate: number;
}

/**
 * No inspector in this demo has a real mailbox of their own, so every seed
 * inspector's notification email points at the same real test inbox — lets
 * the Graph email-sending integration (src/server/graph-mail.ts) be
 * demonstrated end to end regardless of which inspector a change assigns.
 */
export const DEMO_INSPECTOR_EMAIL = "ajit.thorat@ideastoimpacts.com";

const SEEDS: InspectorSeed[] = [
  {
    id: "inspector-michael-rodriguez",
    name: "Michael Rodriguez",
    title: "Senior Building Inspector",
    avatar: "MR",
    homeDistrict: "huntersville",
    allowedDistricts: ["huntersville"],
    skills: ["Building", "Structural", "Foundation", "Framing", "Final"],
    certifications: ["StructuralCertification"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 94,
  },
  {
    id: "inspector-daniel-brooks",
    name: "Daniel Brooks",
    title: "Senior Building Inspector",
    avatar: "DB",
    homeDistrict: "huntersville",
    allowedDistricts: ["huntersville", "charlotte"],
    skills: ["Building", "Structural", "Foundation", "Framing"],
    certifications: ["StructuralCertification"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 20,
  },
  {
    id: "inspector-emily-carter",
    name: "Emily Carter",
    title: "Building Inspector II",
    avatar: "EC",
    homeDistrict: "charlotte",
    allowedDistricts: ["charlotte"],
    skills: ["Electrical", "Building"],
    certifications: ["ElectricalLicense"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 38,
  },
  {
    id: "inspector-lisa-patel",
    name: "Lisa Patel",
    title: "Building Inspector",
    avatar: "LP",
    homeDistrict: "charlotte",
    allowedDistricts: ["charlotte", "huntersville"],
    skills: ["Building", "Final", "Electrical"],
    certifications: ["ElectricalLicense"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 40,
  },
  {
    id: "inspector-david-kim",
    name: "David Kim",
    title: "Building Inspector",
    avatar: "DK",
    homeDistrict: "matthews",
    allowedDistricts: ["matthews"],
    skills: ["Plumbing", "Mechanical"],
    certifications: ["PlumbingLicense"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 32,
  },
  {
    id: "inspector-james-ortiz",
    name: "James Ortiz",
    title: "Building Inspector",
    avatar: "JO",
    homeDistrict: "matthews",
    allowedDistricts: ["matthews"],
    skills: ["Plumbing", "Mechanical", "HVAC"],
    certifications: ["PlumbingLicense"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 35,
  },
  {
    id: "inspector-maria-hernandez",
    name: "Maria Hernandez",
    title: "Senior Building Inspector",
    avatar: "MH",
    homeDistrict: "pineville",
    allowedDistricts: ["pineville"],
    skills: ["Electrical", "FireLifeSafety"],
    certifications: ["ElectricalLicense", "FireLifeSafetyCertification"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 36,
  },
  {
    id: "inspector-carlos-mendoza",
    name: "Carlos Mendoza",
    title: "Building Inspector",
    avatar: "CM",
    homeDistrict: "pineville",
    allowedDistricts: ["pineville"],
    skills: ["Building", "Foundation", "Framing", "Final"],
    certifications: [],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 42,
  },
  {
    id: "inspector-robert-williams",
    name: "Robert Williams",
    title: "Senior Building Inspector",
    avatar: "RW",
    homeDistrict: "steelecreek",
    allowedDistricts: ["steelecreek"],
    skills: ["Building", "Final", "Accessibility"],
    certifications: ["AccessibilityCertification"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 48,
  },
  {
    id: "inspector-angela-foster",
    name: "Angela Foster",
    title: "Building Inspector",
    avatar: "AF",
    homeDistrict: "steelecreek",
    allowedDistricts: ["steelecreek"],
    skills: ["Building", "Foundation", "Roofing"],
    certifications: [],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 25,
  },
  {
    id: "inspector-sofia-ramirez",
    name: "Sofia Ramirez",
    title: "Building Inspector",
    avatar: "SR",
    homeDistrict: "charlotte",
    allowedDistricts: ["charlotte"],
    skills: ["Building", "Structural", "Foundation", "Framing", "Final"],
    certifications: ["StructuralCertification"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "Available",
    travelMinutesEstimate: 0,
  },
  {
    id: "inspector-kevin-obrien",
    name: "Kevin O'Brien",
    title: "Building Inspector",
    avatar: "KO",
    homeDistrict: "charlotte",
    allowedDistricts: ["charlotte"],
    skills: ["Electrical", "Plumbing"],
    certifications: ["ElectricalLicense", "PlumbingLicense"],
    workStart: "07:30",
    workEnd: "16:30",
    breakMinutes: 30,
    maxDailyMinutes: 480,
    status: "OffDuty",
    travelMinutesEstimate: 0,
  },
];

function buildInspector(seed: InspectorSeed): Inspector {
  const assignedMinutes = getInspectionsForInspector(seed.id).reduce(
    (sum, inspection) => sum + inspection.estimatedDuration,
    0,
  );
  const travelMinutes = seed.travelMinutesEstimate;
  const utilization = Math.round(
    ((assignedMinutes + travelMinutes) / seed.maxDailyMinutes) * 100,
  );

  const { travelMinutesEstimate: _unused, ...rest } = seed;
  void _unused;

  return {
    ...rest,
    email: DEMO_INSPECTOR_EMAIL,
    currentLocation: DISTRICT_CENTERS[seed.homeDistrict],
    assignedMinutes,
    travelMinutes,
    utilization,
  };
}

export const INSPECTORS: Inspector[] = SEEDS.map(buildInspector);

export function getInspector(id: string): Inspector | undefined {
  return INSPECTORS.find((inspector) => inspector.id === id);
}
