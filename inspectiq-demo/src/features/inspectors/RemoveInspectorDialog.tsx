"use client";

import { Dialog } from "@/components/Dialog";

interface RemoveInspectorDialogProps {
  open: boolean;
  inspectorName: string;
  affectedCount: number;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function RemoveInspectorDialog({
  open,
  inspectorName,
  affectedCount,
  error,
  onClose,
  onConfirm,
}: RemoveInspectorDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Remove ${inspectorName}?`}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex h-9 items-center rounded-md bg-danger px-3.5 text-[13px] font-semibold text-white hover:opacity-90"
          >
            Remove inspector
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {error && <p className="rounded-md bg-danger-bg px-3 py-2 text-[13px] font-semibold text-danger">{error}</p>}
        <p className="text-body text-text-secondary">
          This removes {inspectorName} from the roster.
          {affectedCount > 0
            ? ` ${affectedCount} inspection${affectedCount === 1 ? "" : "s"} currently assigned to them will be marked Unassigned so they can be reassigned from the Schedule screen.`
            : " They have no inspections currently assigned."}
        </p>
      </div>
    </Dialog>
  );
}
