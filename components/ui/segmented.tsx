"use client";

import * as React from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/motion/tabs";

interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
}

interface SegmentedProps<T extends string> {
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

/** A segmented control: beUI Tabs in its "segment" variant, without panels. */
function Segmented<T extends string>({
  value,
  options,
  onChange,
  disabled,
  className,
  ...aria
}: SegmentedProps<T>) {
  return (
    <Tabs value={value} onValueChange={(next) => onChange(next as T)} variant="segment">
      <TabsList data-slot="segmented" className={className} {...aria}>
        {options.map((opt) => (
          <TabsTrigger
            key={opt.value}
            value={opt.value}
            disabled={disabled}
            // Filters are not calls to action: leave the accent to buttons.
            indicatorClassName="bg-muted"
            className="px-3 text-[13px] [&_[data-tabs-label]]:text-foreground"
          >
            {opt.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

export { Segmented };
export type { SegmentedOption };
