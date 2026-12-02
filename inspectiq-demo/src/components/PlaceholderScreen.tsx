interface PlaceholderScreenProps {
  title: string;
  subtitle?: string;
}

/**
 * Shared "real route, minimal empty state" screen for every nav destination
 * whose real content is built in a later milestone. Intentionally does not
 * render fabricated KPIs, tables, or charts.
 */
export function PlaceholderScreen({ title, subtitle }: PlaceholderScreenProps) {
  return (
    <div>
      <h1 className="text-page-title text-text-primary">{title}</h1>
      {subtitle && (
        <p className="mt-1 text-body text-text-secondary">{subtitle}</p>
      )}

      <div className="mt-6 rounded-lg border border-border bg-surface-subtle px-6 py-10 text-center">
        <p className="text-body-strong text-text-primary">
          Coming in a later milestone
        </p>
        <p className="mt-1 text-body text-text-secondary">
          This screen is a working route with no content built yet.
        </p>
      </div>
    </div>
  );
}
