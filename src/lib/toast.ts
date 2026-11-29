/**
 * Tiny toast store: call `toast.success("…")` / `toast.error("…")` from any client code;
 * <Toaster /> (in the root layout) shows them in the top-right corner.
 */
export type ToastKind = "success" | "error" | "info";
export type Toast = { id: number; kind: ToastKind; text: string };

const DURATION: Record<ToastKind, number> = { success: 3500, info: 4000, error: 6000 };
const MAX = 4;

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const emit = () => listeners.forEach((l) => l());

export function dismissToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function push(kind: ToastKind, text: string) {
  if (!text) return;
  // the same message again replaces the old one instead of stacking
  for (const t of toasts) if (t.text === text) dismissToast(t.id);
  const id = nextId++;
  toasts = [...toasts, { id, kind, text }].slice(-MAX);
  timers.set(
    id,
    setTimeout(() => dismissToast(id), DURATION[kind]),
  );
  emit();
}

export const toast = {
  success: (text: string) => push("success", text),
  error: (text: string) => push("error", text),
  info: (text: string) => push("info", text),
};

const EMPTY: Toast[] = [];
export const toastStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  get: () => toasts,
  getServer: () => EMPTY,
};
