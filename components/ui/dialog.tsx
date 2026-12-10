"use client";

import * as React from "react";

import {
  CenterMorphModal,
  CenterMorphModalClose,
  CenterMorphModalContent,
  CenterMorphModalTrigger,
} from "@/components/motion/center-morph-modal";
import { cn } from "@/lib/utils";

/**
 * Dialog composed from beUI's CenterMorphModal. Keeps the Dialog* names used
 * across the app; every surface, backdrop and close control is beUI's.
 */
function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  children,
}: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <CenterMorphModal open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      {children}
    </CenterMorphModal>
  );
}

const DialogTrigger = CenterMorphModalTrigger;
const DialogClose = CenterMorphModalClose;

function DialogTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return (
    <h2
      data-slot="dialog-title"
      className={cn("text-lg font-semibold tracking-tight text-foreground", className)}
      {...props}
    />
  );
}

/** Text of the first DialogTitle inside `node`, used as the dialog's accessible name. */
function findTitle(node: React.ReactNode): string | undefined {
  let found: string | undefined;
  React.Children.forEach(node, (child) => {
    if (found || !React.isValidElement(child)) return;
    const props = child.props as { children?: React.ReactNode };
    if (child.type === DialogTitle) {
      const text = React.Children.toArray(props.children)
        .filter((c) => typeof c === "string" || typeof c === "number")
        .join("");
      if (text) found = text;
      return;
    }
    found = findTitle(props.children);
  });
  return found;
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ariaLabel,
  initialFocus,
}: {
  className?: string;
  children: React.ReactNode;
  showCloseButton?: boolean;
  ariaLabel?: string;
  initialFocus?: "first-control" | "panel";
}) {
  return (
    <CenterMorphModalContent
      ariaLabel={ariaLabel ?? findTitle(children) ?? "对话框"}
      showCloseButton={showCloseButton}
      closeButtonLabel="关闭"
      dismissLabel="关闭对话框"
      initialFocus={initialFocus}
      radius={24}
      // beUI's default drop-shadow filter on the panel wrapper plus a
      // full-screen backdrop blur re-rasterize on every animated frame inside
      // the dialog (measured ~45 of 50 frames over 50ms while switching
      // settings tabs). The panel's border and a darker plain scrim separate
      // it just as clearly and stay smooth.
      shadow={false}
      backdropClassName="bg-black/40 backdrop-blur-none"
      className={cn("grid gap-5 p-6 text-sm text-popover-foreground", className)}
    >
      {children}
    </CenterMorphModalContent>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-1.5 pr-10", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn("flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="dialog-description"
      className={cn("text-sm leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
};
