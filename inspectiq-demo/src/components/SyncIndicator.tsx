/**
 * No real Accela sync has occurred yet in Milestone 1, so this shows an honest
 * neutral state rather than a fabricated timestamp. See README.md "Milestone 1
 * assumptions".
 */
export function SyncIndicator() {
  return (
    <span className="text-metadata text-text-muted">Not yet synced</span>
  );
}
