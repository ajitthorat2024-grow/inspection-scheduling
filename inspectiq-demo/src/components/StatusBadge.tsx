export type StatusTone = "success" | "info" | "warning" | "danger" | "neutral";

interface StatusBadgeProps {
  label: string;
  tone: StatusTone;
}

const TONE_CLASSES: Record<StatusTone, { bg: string; text: string; dot: string }> = {
  success: { bg: "bg-success-bg", text: "text-success", dot: "bg-success" },
  info: { bg: "bg-info-bg", text: "text-info-text", dot: "bg-primary" },
  warning: { bg: "bg-warning-bg", text: "text-warning", dot: "bg-warning" },
  danger: { bg: "bg-danger-bg", text: "text-danger", dot: "bg-danger" },
  neutral: { bg: "bg-neutral-bg", text: "text-text-secondary", dot: "bg-text-muted" },
};

export function StatusBadge({ label, tone }: StatusBadgeProps) {
  const classes = TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[11px] font-[650] ${classes.bg} ${classes.text}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${classes.dot}`} />
      {label}
    </span>
  );
}
