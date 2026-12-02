interface UtilizationBarProps {
  utilization: number;
  widthPx?: number;
}

/** Horizontal capacity bar with a preferred threshold marker at 85%. */
export function UtilizationBar({ utilization, widthPx = 96 }: UtilizationBarProps) {
  const tone =
    utilization >= 100 ? "bg-danger" : utilization >= 85 ? "bg-warning" : "bg-primary";

  return (
    <div
      className="relative h-2 rounded-full bg-neutral-bg"
      style={{ width: widthPx }}
      role="img"
      aria-label={`${utilization}% utilized`}
    >
      <div
        className={`h-2 rounded-full ${tone}`}
        style={{ width: `${Math.min(100, utilization)}%` }}
      />
      <div
        className="absolute top-0 h-2 w-px bg-border-strong"
        style={{ left: "85%" }}
        aria-hidden
      />
    </div>
  );
}
