import type { ReactNode } from "react";
import type { ToastInput, ToastStatus } from "@/components/motion/animated-toast-stack";

/**
 * App-wide toast API with sonner-style calls (`toast.success("…")`). Calls are
 * forwarded to the mounted <Toaster />, which renders beUI's AnimatedToastStack.
 * Calls made before the Toaster mounts are queued and flushed on mount.
 */

export interface ToastOptions {
  description?: ReactNode;
  duration?: number;
  id?: string;
}

type Show = (input: ToastInput) => string;

let show: Show | null = null;
const queue: ToastInput[] = [];
let seed = 0;

export function bindToaster(next: Show | null) {
  show = next;
  if (show) {
    for (const input of queue.splice(0)) show(input);
  }
}

function emit(status: ToastStatus, title: ReactNode, options: ToastOptions = {}): string {
  const id = options.id ?? `app-toast-${Date.now()}-${seed++}`;
  const input: ToastInput = { id, status, title, ...options };
  if (show) show(input);
  else queue.push(input);
  return id;
}

export const toast = {
  message: (title: ReactNode, options?: ToastOptions) => emit("neutral", title, options),
  info: (title: ReactNode, options?: ToastOptions) => emit("info", title, options),
  /** Stays until replaced: emit another toast with the same `id` to resolve it. */
  loading: (title: ReactNode, options?: ToastOptions) =>
    emit("loading", title, { duration: 0, ...options }),
  success: (title: ReactNode, options?: ToastOptions) => emit("success", title, options),
  error: (title: ReactNode, options?: ToastOptions) => emit("error", title, options),
  // beUI has no warning tone; warnings use the neutral surface.
  warning: (title: ReactNode, options?: ToastOptions) => emit("neutral", title, options),
};
