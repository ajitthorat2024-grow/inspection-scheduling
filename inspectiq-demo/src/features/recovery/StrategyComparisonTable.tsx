import type { ComparisonRow } from "@/features/recovery/selectors";

interface StrategyComparisonTableProps {
  rows: ComparisonRow[];
}

function bestIndex(row: ComparisonRow): number | null {
  if (row.higherIsBetter === null) return null;
  const [a, b, c] = row.rawValues;
  const best = row.higherIsBetter ? Math.max(a, b, c) : Math.min(a, b, c);
  return row.rawValues.indexOf(best);
}

export function StrategyComparisonTable({ rows }: StrategyComparisonTableProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left">
        <thead className="bg-surface-subtle">
          <tr className="text-table-header text-text-muted">
            <th className="px-3 py-2">Metric</th>
            <th className="px-3 py-2 text-right">Strategy A</th>
            <th className="px-3 py-2 text-right">Strategy B</th>
            <th className="px-3 py-2 text-right">Strategy C</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => {
            const best = bestIndex(row);
            return (
              <tr key={row.metric} className="text-table-cell text-text-primary">
                <td className="px-3 py-2">{row.metric}</td>
                {row.values.map((value, i) => (
                  <td
                    key={i}
                    className={`px-3 py-2 text-right ${i === best ? "bg-surface-selected font-semibold text-primary" : ""}`}
                  >
                    {value}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
