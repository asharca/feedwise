"use client";

import { useEffect } from "react";
import {
  AnimatedToastStack,
  useAnimatedToastStack,
  type ToastPosition,
} from "@/components/motion/animated-toast-stack";
import { bindToaster } from "@/lib/toast";

/** Mounts beUI's AnimatedToastStack and receives calls from `@/lib/toast`. */
export function Toaster({ position = "bottom-right" }: { position?: ToastPosition }) {
  const { toasts, showToast, dismissToast } = useAnimatedToastStack({ limit: 6 });

  useEffect(() => {
    bindToaster(showToast);
    return () => bindToaster(null);
  }, [showToast]);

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
