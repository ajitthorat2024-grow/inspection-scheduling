import type { DistrictId } from "@/types/district";
import type { Skill, Certification } from "@/types/skill";
import type { GeoPoint } from "@/types/geo";

export type InspectorStatus =
  | "Available"
  | "OnRoute"
  | "Inspecting"
  | "Break"
  | "Absent"
  | "OffDuty";

export interface Inspector {
  id: string;
  name: string;
  title: string;
  avatar: string;
  /** Notification mailbox for schedule-change emails (see src/server/graph-mail.ts). */
  email: string;
  homeDistrict: DistrictId;
  allowedDistricts: DistrictId[];
  skills: Skill[];
  certifications: Certification[];
  workStart: string;
  workEnd: string;
  breakMinutes: number;
  maxDailyMinutes: number;
  assignedMinutes: number;
  travelMinutes: number;
  status: InspectorStatus;
  currentLocation: GeoPoint;
  utilization: number;
}
