import * as React from "react";

import { cn } from "@/lib/utils";

/** Multi-line field in the beUI Input language: hairline border, soft focus ring. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-20 w-full rounded-2xl border border-border bg-transparent px-3.5 py-2.5 text-base leading-6 text-foreground caret-foreground outline-none transition-colors duration-200",
        "placeholder:text-muted-foreground/60 hover:border-border-strong",
        "focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring/40",
        "aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/25",
        "disabled:cursor-not-allowed disabled:opacity-60 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
