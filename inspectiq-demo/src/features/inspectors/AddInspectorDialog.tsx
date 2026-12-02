"use client";

import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { DISTRICT_CENTERS } from "@/data/districts";
import { DEMO_INSPECTOR_EMAIL } from "@/data/inspectors";
import { DISTRICT_LABELS } from "@/types";
import type { Certification, DistrictId, Inspector, Skill } from "@/types";

const ALL_DISTRICTS: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];
const ALL_SKILLS: Skill[] = [
  "Building",
  "Structural",
  "Foundation",
  "Framing",
  "Final",
  "Electrical",
  "Plumbing",
  "Mechanical",
  "HVAC",
  "FireLifeSafety",
  "Accessibility",
  "Roofing",
];
const ALL_CERTIFICATIONS: Certification[] = [
  "StructuralCertification",
  "ElectricalLicense",
  "PlumbingLicense",
  "FireLifeSafetyCertification",
  "AccessibilityCertification",
];

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function uniqueInspectorId(name: string, existingIds: Set<string>): string {
  const base = `inspector-${slugify(name) || "new"}`;
  if (!existingIds.has(base)) return base;
  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) suffix += 1;
  return `${base}-${suffix}`;
}

function toggle<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

interface AddInspectorDialogProps {
  open: boolean;
  onClose: () => void;
  onAdd: (inspector: Inspector) => Promise<void>;
  existingIds: Set<string>;
}

export function AddInspectorDialog({ open, onClose, onAdd, existingIds }: AddInspectorDialogProps) {
  const [name, setName] = useState("");
  const [title, setTitle] = useState("Building Inspector");
  const [homeDistrict, setHomeDistrict] = useState<DistrictId>("charlotte");
  const [allowedDistricts, setAllowedDistricts] = useState<DistrictId[]>(["charlotte"]);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [workStart, setWorkStart] = useState("07:30");
  const [workEnd, setWorkEnd] = useState("16:30");
  const [maxDailyMinutes, setMaxDailyMinutes] = useState(480);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function reset() {
    setName("");
    setTitle("Building Inspector");
    setHomeDistrict("charlotte");
    setAllowedDistricts(["charlotte"]);
    setSkills([]);
    setCertifications([]);
    setWorkStart("07:30");
    setWorkEnd("16:30");
    setMaxDailyMinutes(480);
    setError(null);
    setSaving(false);
  }

  function handleClose() {
    reset();
    onClose();
  }

  function handleHomeDistrictChange(district: DistrictId) {
    setHomeDistrict(district);
    setAllowedDistricts((prev) => (prev.includes(district) ? prev : [...prev, district]));
  }

  async function handleSubmit() {
    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    if (skills.length === 0) {
      setError("Select at least one skill.");
      return;
    }

    const inspector: Inspector = {
      id: uniqueInspectorId(name, existingIds),
      name: name.trim(),
      title: title.trim() || "Building Inspector",
      avatar: initialsOf(name),
      email: DEMO_INSPECTOR_EMAIL,
      homeDistrict,
      allowedDistricts: allowedDistricts.length > 0 ? allowedDistricts : [homeDistrict],
      skills,
      certifications,
      workStart,
      workEnd,
      breakMinutes: 30,
      maxDailyMinutes,
      assignedMinutes: 0,
      travelMinutes: 0,
      status: "Available",
      currentLocation: DISTRICT_CENTERS[homeDistrict],
      utilization: 0,
    };

    setError(null);
    setSaving(true);
    try {
      await onAdd(inspector);
      reset();
    } catch (err) {
      setSaving(false);
      setError(err instanceof Error ? err.message : "Failed to save the new inspector to the database.");
    }
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      title="Add inspector"
      width={640}
      footer={
        <>
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="flex h-9 items-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? "Saving…" : "Add inspector"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && (
          <p className="rounded-md bg-danger-bg px-3 py-2 text-[13px] font-semibold text-danger">{error}</p>
        )}

        <Field label="Name">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Priya Natarajan"
            className="h-9 w-full rounded-md border border-border-strong px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
          />
        </Field>

        <Field label="Title">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-9 w-full rounded-md border border-border-strong px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
          />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Home city">
            <select
              value={homeDistrict}
              onChange={(e) => handleHomeDistrictChange(e.target.value as DistrictId)}
              className="h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
            >
              {ALL_DISTRICTS.map((d) => (
                <option key={d} value={d}>
                  {DISTRICT_LABELS[d]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Max daily minutes">
            <input
              type="number"
              min={60}
              step={30}
              value={maxDailyMinutes}
              onChange={(e) => setMaxDailyMinutes(Number(e.target.value) || 480)}
              className="h-9 w-full rounded-md border border-border-strong px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Work start">
            <input
              type="time"
              value={workStart}
              onChange={(e) => setWorkStart(e.target.value)}
              className="h-9 w-full rounded-md border border-border-strong px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
            />
          </Field>
          <Field label="Work end">
            <input
              type="time"
              value={workEnd}
              onChange={(e) => setWorkEnd(e.target.value)}
              className="h-9 w-full rounded-md border border-border-strong px-2.5 text-[13px] text-text-primary outline-none focus:border-primary"
            />
          </Field>
        </div>

        <Field label="Allowed cities">
          <CheckboxGroup
            options={ALL_DISTRICTS.map((d) => ({ value: d, label: DISTRICT_LABELS[d] }))}
            selected={allowedDistricts}
            onToggle={(d) => setAllowedDistricts((prev) => toggle(prev, d))}
          />
        </Field>

        <Field label="Skills">
          <CheckboxGroup
            options={ALL_SKILLS.map((s) => ({ value: s, label: s }))}
            selected={skills}
            onToggle={(s) => setSkills((prev) => toggle(prev, s))}
          />
        </Field>

        <Field label="Certifications">
          <CheckboxGroup
            options={ALL_CERTIFICATIONS.map((c) => ({ value: c, label: c }))}
            selected={certifications}
            onToggle={(c) => setCertifications((prev) => toggle(prev, c))}
          />
        </Field>
      </div>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-label text-text-secondary">{label}</span>
      <div className="mt-1">{children}</div>
    </label>
  );
}

function CheckboxGroup<T extends string>({
  options,
  selected,
  onToggle,
}: {
  options: { value: T; label: string }[];
  selected: T[];
  onToggle: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = selected.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onToggle(option.value)}
            aria-pressed={active}
            className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[12px] font-[650] ${
              active
                ? "border-primary bg-surface-selected text-primary"
                : "border-border-strong text-text-secondary hover:bg-surface-subtle"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
