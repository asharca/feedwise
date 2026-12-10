import { cn } from "@/lib/utils";

/** Placeholder block with beUI's shimmer sweep. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn(
        "animate-shimmer rounded-xl bg-[linear-gradient(90deg,var(--muted)_0%,color-mix(in_oklch,var(--foreground)_8%,var(--muted))_50%,var(--muted)_100%)] bg-[length:200%_100%]",
        className,
      )}
      {...props}
    />
  );
}

export { Skeleton };
