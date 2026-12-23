"use client";

import { SelectField } from "@/components/ui/select";

interface OptionSelectProps<T extends string> {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

/** Compact select for a secondary filter next to a segmented control. */
export function OptionSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: OptionSelectProps<T>) {
  return (
    <SelectField
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value as T)}
      className="w-28 shrink-0 [&_button]:h-9 [&_button]:text-[13px]"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </SelectField>
  );
}
