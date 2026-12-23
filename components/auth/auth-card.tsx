import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";

/** Centered account card shared by the sign-in and sign-up pages. */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-background px-4 py-16">
      <div
        aria-hidden="true"
        className="grid-noise pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
      />
      <div className="relative w-full max-w-md rounded-3xl border border-border bg-background/80 p-7 backdrop-blur-xl sm:p-8">
        <div className="flex flex-col items-center text-center">
          <BrandLogo aria-label="Feedwise" className="size-11" />
          <h1 className="mt-4 text-3xl font-medium tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="mt-7">{children}</div>
        <p className="mt-6 text-center text-sm text-muted-foreground">{footer}</p>
      </div>
    </main>
  );
}

export const AUTH_FIELD_CLASSES = { field: "h-10", input: "text-sm" };
