interface StaleDataBannerProps {
  /**
   * Non-null means the caller has already determined the data is stale and
   * supplies the last real sync time to display. Null (including "never
   * synced yet") renders nothing — this component only presents, it never
   * decides staleness itself.
   */
  staleSinceLabel: string | null;
}

export function StaleDataBanner({ staleSinceLabel }: StaleDataBannerProps) {
  if (!staleSinceLabel) return null;

  return (
    <div className="rounded-md border border-warning-bg bg-warning-bg px-3 py-2 text-body text-warning">
      Operational data last synchronized at {staleSinceLabel}. Recommendations are temporarily
      unavailable.
    </div>
  );
}
