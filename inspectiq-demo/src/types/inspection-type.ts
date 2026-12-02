import type { Skill, Certification } from "@/types/skill";

export type Trade =
  | "Building"
  | "Electrical"
  | "Plumbing"
  | "Mechanical"
  | "FireLifeSafety";

export interface InspectionType {
  id: string;
  name: string;
  trade: Trade;
  defaultDuration: number;
  requiredSkills: Skill[];
  requiredCertifications: Certification[];
  priorityWeight: number;
}
