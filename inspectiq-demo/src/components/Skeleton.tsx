interface SkeletonProps {
  className?: string;
}

/** Neutral pulsing placeholder that preserves final layout dimensions. */
export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse rounded-md bg-neutral-bg ${className}`}
      aria-hidden
    />
  );
}
