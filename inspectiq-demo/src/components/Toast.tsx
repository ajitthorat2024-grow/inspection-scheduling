"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";

interface ToastMessage {
  id: number;
  text: string;
  tone: "success" | "error";
}

let toastSequence = 0;

/** UX_SPECIFICATION.md §5.8 — success auto-dismisses after 5s, errors stay until dismissed. */
export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage["tone"] = "success") => {
    toastSequence += 1;
    setToast({ id: toastSequence, text, tone });
  }, []);

  const dismiss = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast || toast.tone === "error") return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  return { toast, showToast, dismiss };
}

export function ToastViewport({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const toneClass =
    toast.tone === "success"
      ? "border-success bg-success-bg text-success"
      : "border-danger bg-danger-bg text-danger";

  return (
    <div
      role="status"
      className={`fixed right-3 top-[68px] z-50 w-[360px] rounded-md border px-4 py-3 text-body shadow-[var(--shadow-overlay)] ${toneClass}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span>{toast.text}</span>
        <button type="button" onClick={onDismiss} aria-label="Dismiss">
          <X size={14} strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
}
