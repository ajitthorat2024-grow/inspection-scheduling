/** MASTER_BUILD_PROMPT.md §39 — every recommendation/decision produces one of these. */
export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  objectType: string;
  objectId: string;
  before: string | null;
  after: string | null;
  reason: string;
}
