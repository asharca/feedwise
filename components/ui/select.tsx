"use client";

import * as React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/motion/select";
import { cn } from "@/lib/utils";

interface OptionData {
  value: string;
  label: string;
  disabled: boolean;
}

function textOf(node: React.ReactNode): string {
  return React.Children.toArray(node)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : React.isValidElement<{ children?: React.ReactNode }>(child)
          ? textOf(child.props.children)
          : "",
    )
    .join("");
}

/** Collect `<option>` elements (including mapped arrays and fragments). */
function collectOptions(node: React.ReactNode, out: OptionData[] = []): OptionData[] {
  React.Children.forEach(node, (child) => {
    if (!React.isValidElement(child)) return;
    const props = child.props as {
      value?: string | number;
      disabled?: boolean;
      children?: React.ReactNode;
    };
    if (child.type === "option") {
      const label = textOf(props.children);
      out.push({ value: String(props.value ?? label), label, disabled: Boolean(props.disabled) });
    } else {
      collectOptions(props.children, out);
    }
  });
  return out;
}

export interface SelectFieldProps {
  value: string | number;
  /** Receives a minimal change event so existing `e.target.value` handlers keep working. */
  onChange: (event: { target: { value: string } }) => void;
  children: React.ReactNode;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}

/**
 * Select field rendered entirely with beUI Select parts. Accepts `<option>`
 * children so call sites read like a native select.
 */
export function SelectField({
  value,
  onChange,
  children,
  id,
  disabled,
  placeholder,
  className,
  "aria-label": ariaLabel,
}: SelectFieldProps) {
  const options = collectOptions(children);
  return (
    <Select
      value={String(value)}
      onValueChange={(next) => onChange({ target: { value: next } })}
      disabled={disabled}
      id={id}
      className={cn("min-w-0", className)}
    >
      <SelectTrigger className="h-10 min-w-0">
        <span className="min-w-0 truncate text-left">
          {ariaLabel && <span className="sr-only">{ariaLabel}：</span>}
          <SelectValue placeholder={placeholder} />
        </span>
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
