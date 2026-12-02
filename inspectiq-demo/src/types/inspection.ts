import type { DistrictId } from "@/types/district";
import type { Trade } from "@/types/inspection-type";

export type Priority = "P1" | "P2" | "P3" | "P4";

export type InspectionStatus =
  | "Scheduled"
  | "Requested"
  | "Completed"
  | "InProgress"
  | "AtRisk"
  | "Delayed"
  | "Unassigned";

export type PermitStatus = "Issued" | "Active" | "OnHold";

export type EligibilityStatus =
  | "Ready"
  | "PendingFees"
  | "PendingPlans"
  | "Restricted";

export interface Inspection {
  id: string;
  accelaRecordId: string;
  permitNumber: string;
  inspectionType: string;
  trade: Trade;
  address: string;
  latitude: number;
  longitude: number;
  district: DistrictId;
  applicant: string;
  contractor: string;
  /** Null for some real PIIP-ingested permits that never captured a phone number — synthetic seed data always has one. */
  applicantPhone: string | null;
  requestedDate: string;
  serviceWindowStart: string;
  serviceWindowEnd: string;
  estimatedDuration: number;
  assignedInspector: string | null;
  priority: Priority;
  status: InspectionStatus;
  permitStatus: PermitStatus;
  eligibility: EligibilityStatus;
  dependencies: string[];
  specialInstructions: string | null;
}
