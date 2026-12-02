import type { InspectionType } from "@/types";

/**
 * MASTER_BUILD_PROMPT.md §12. Every duration is unique per that section's
 * instruction. requiredSkills/requiredCertifications drive eligibility checks.
 */
export const INSPECTION_TYPES: InspectionType[] = [
  {
    id: "footing",
    name: "Footing",
    trade: "Building",
    defaultDuration: 30,
    requiredSkills: ["Foundation"],
    requiredCertifications: [],
    priorityWeight: 1,
  },
  {
    id: "foundation",
    name: "Foundation",
    trade: "Building",
    defaultDuration: 45,
    requiredSkills: ["Foundation"],
    requiredCertifications: [],
    priorityWeight: 1,
  },
  {
    id: "slab",
    name: "Slab",
    trade: "Building",
    defaultDuration: 40,
    requiredSkills: ["Foundation"],
    requiredCertifications: [],
    priorityWeight: 1,
  },
  {
    id: "rough-framing",
    name: "Rough Framing",
    trade: "Building",
    defaultDuration: 50,
    requiredSkills: ["Framing"],
    requiredCertifications: [],
    priorityWeight: 2,
  },
  /** Generic "Framing" — same reason as generic "plumbing"/"electric": a real PIIP intake record used its own type_id ("framing") instead of an InspectIQ catalog id. */
  {
    id: "framing",
    name: "Framing",
    trade: "Building",
    defaultDuration: 34,
    requiredSkills: ["Framing"],
    requiredCertifications: [],
    priorityWeight: 2,
  },
  {
    id: "final-building",
    name: "Final Building",
    trade: "Building",
    defaultDuration: 60,
    requiredSkills: ["Building", "Final"],
    requiredCertifications: [],
    priorityWeight: 2,
  },
  {
    id: "rough-electrical",
    name: "Rough Electrical",
    trade: "Electrical",
    defaultDuration: 35,
    requiredSkills: ["Electrical"],
    requiredCertifications: ["ElectricalLicense"],
    priorityWeight: 2,
  },
  {
    id: "final-electrical",
    name: "Final Electrical",
    trade: "Electrical",
    defaultDuration: 38,
    requiredSkills: ["Electrical"],
    requiredCertifications: ["ElectricalLicense"],
    priorityWeight: 2,
  },
  /** Generic "Electrical" — same reason as generic "plumbing" below: a real PIIP intake record used its own type_id ("electric") instead of an InspectIQ catalog id. */
  {
    id: "electric",
    name: "Electrical",
    trade: "Electrical",
    defaultDuration: 36,
    requiredSkills: ["Electrical"],
    requiredCertifications: ["ElectricalLicense"],
    priorityWeight: 2,
  },
  {
    id: "rough-plumbing",
    name: "Rough Plumbing",
    trade: "Plumbing",
    defaultDuration: 33,
    requiredSkills: ["Plumbing"],
    requiredCertifications: ["PlumbingLicense"],
    priorityWeight: 2,
  },
  {
    id: "final-plumbing",
    name: "Final Plumbing",
    trade: "Plumbing",
    defaultDuration: 28,
    requiredSkills: ["Plumbing"],
    requiredCertifications: ["PlumbingLicense"],
    priorityWeight: 2,
  },
  /**
   * Generic "Plumbing" — distinct from the stage-specific rough-plumbing /
   * final-plumbing above. Added because a real PIIP permit record (synced
   * or copy-pasted in with PIIP's own type_id vocabulary, "plumbing"
   * rather than a translated InspectIQ catalog id) landed in the
   * inspections container and crashed getInspectionType(). See README.
   */
  {
    id: "plumbing",
    name: "Plumbing",
    trade: "Plumbing",
    defaultDuration: 32,
    requiredSkills: ["Plumbing"],
    requiredCertifications: ["PlumbingLicense"],
    priorityWeight: 2,
  },
  {
    id: "mechanical",
    name: "Mechanical",
    trade: "Mechanical",
    defaultDuration: 42,
    requiredSkills: ["Mechanical"],
    requiredCertifications: [],
    priorityWeight: 2,
  },
  {
    id: "hvac",
    name: "HVAC",
    trade: "Mechanical",
    defaultDuration: 48,
    requiredSkills: ["HVAC"],
    requiredCertifications: [],
    priorityWeight: 2,
  },
  {
    id: "fire-life-safety",
    name: "Fire/Life Safety",
    trade: "FireLifeSafety",
    defaultDuration: 55,
    requiredSkills: ["FireLifeSafety"],
    requiredCertifications: ["FireLifeSafetyCertification"],
    priorityWeight: 3,
  },
  {
    id: "accessibility",
    name: "Accessibility",
    trade: "Building",
    defaultDuration: 44,
    requiredSkills: ["Accessibility"],
    requiredCertifications: ["AccessibilityCertification"],
    priorityWeight: 2,
  },
  {
    id: "emergency-structural",
    name: "Emergency Structural Inspection",
    trade: "Building",
    defaultDuration: 60,
    requiredSkills: ["Structural"],
    requiredCertifications: ["StructuralCertification"],
    priorityWeight: 4,
  },
  {
    id: "roofing",
    name: "Roofing",
    trade: "Building",
    defaultDuration: 37,
    requiredSkills: ["Roofing"],
    requiredCertifications: [],
    priorityWeight: 1,
  },
  {
    id: "temp-co",
    name: "Temporary Certificate of Occupancy",
    trade: "Building",
    defaultDuration: 52,
    requiredSkills: ["Building", "Final"],
    requiredCertifications: [],
    priorityWeight: 3,
  },
  {
    id: "final-co",
    name: "Final Certificate of Occupancy",
    trade: "Building",
    defaultDuration: 65,
    requiredSkills: ["Building", "Final"],
    requiredCertifications: [],
    priorityWeight: 4,
  },
];

export function getInspectionType(id: string): InspectionType {
  const found = INSPECTION_TYPES.find((type) => type.id === id);
  if (!found) {
    throw new Error(`Unknown inspection type id: ${id}`);
  }
  return found;
}
