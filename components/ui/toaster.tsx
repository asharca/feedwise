"use client";

import { useEffect, useRef } from "react";
import {
  AnimatedToastStack,
  useAnimatedToastStack,
  type ToastPosition,
} from "@/components/motion/animated-toast-stack";
import { bindToaster } from "@/lib/toast";

const TOAST_DURATION_MS = 4200;

/** Mounts beUI's AnimatedToastStack and receives calls from `@/lib/toast`. */
export function Toaster({ position = "bottom-right" }: { position?: ToastPosition }) {
  const { toasts, showToast, updateToast, dismissToast } = useAnimatedToastStack({
    limit: 6,
    defaultDuration: TOAST_DURATION_MS,
  });
  const toastsRef = useRef(toasts);
  toastsRef.current = toasts;

  useEffect(() => {
    // Reusing an id updates that toast in place (e.g. "refreshing…" → result)
    // instead of stacking a second one.
    bindToaster((input) => {
      if (input.id && toastsRef.current.some((t) => t.id === input.id)) {
        // A fresh duration restarts the timer, so a resolved loading toast closes.
        updateToast(input.id, {
          description: undefined,
          ...input,
          duration: input.duration ?? TOAST_DURATION_MS,
        });
        return input.id;
      }
      return showToast(input);
    });
    return () => bindToaster(null);
  }, [showToast, updateToast]);

  return (
    <AnimatedToastStack
      toasts={toasts}
      onDismiss={dismissToast}
      position={position}
      fixed
      // Above every overlay (modal, command palette, tooltip) so feedback from
      // actions inside a dialog stays visible.
      className="z-(--z-toast)"
    />
  );
}
