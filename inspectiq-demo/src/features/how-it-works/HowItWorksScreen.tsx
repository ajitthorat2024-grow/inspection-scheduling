"use client";

import Link from "next/link";
import {
  Activity,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  LayoutDashboard,
  Map as MapIcon,
  Plug,
  ScrollText,
  Smartphone,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";
import { INSPECTORS } from "@/data/inspectors";
import { INSPECTIONS } from "@/data/inspections";
import { DISTRICTS } from "@/data/districts";
import { DEMO_SCHEDULING_POLICY } from "@/data/scheduling-policy";
import { getRecoveryStrategies } from "@/features/recovery/selectors";

interface ScreenCard {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
}

const SCREENS: ScreenCard[] = [
  {
    label: "Overview",
    href: "/overview",
    icon: LayoutDashboard,
    description: "Daily KPI snapshot, live county map, needs-attention alerts, and inspector capacity — the landing page.",
  },
  {
    label: "Live Operations",
    href: "/operations",
    icon: Activity,
    description: "Real-time inspector rail, full-bleed map, and event log. Where the absence scenario is triggered and watched.",
  },
  {
    label: "Schedule",
    href: "/schedule",
    icon: CalendarDays,
    description: "Timeline and list views of the day's assignments. Drag an inspection onto another inspector — validity is checked live against real hard/soft constraints.",
  },
  {
    label: "Map",
    href: "/map",
    icon: MapIcon,
    description: "Full county map with filterable layers: operations, routes, capacity by city, and at-risk inspections.",
  },
  {
    label: "Inspectors",
    href: "/inspectors",
    icon: Users,
    description: "Directory of all field inspectors with skills, certifications, and workload — click through to a real per-inspector route and timeline.",
  },
  {
    label: "Exceptions",
    href: "/exceptions",
    icon: TriangleAlert,
    description: "Every operational condition that needs review, grouped into Action required, Monitoring, and Resolved today.",
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    description: "Operational KPIs and charts computed from today's real data, plus a city-by-city metrics table.",
  },
  {
    label: "Integration status",
    href: "/integrations",
    icon: Plug,
    description: "Shows exactly which systems are real Accela demo adapters versus static placeholders — nothing here pretends to be a production connection.",
  },
  {
    label: "Audit trail",
    href: "/audit",
    icon: ScrollText,
    description: "Every recommendation, approval, and synchronization recorded during this session, with actor and reasoning.",
  },
  {
    label: "Mobile Inspector",
    href: "/mobile/inspector",
    icon: Smartphone,
    description: "The field view a real inspector would use: today's route, next inspection, and a working inspection checklist.",
  },
];

const CONSTRAINT_STEPS = [
  {
    title: "1. Accela is the system of record",
    body: "Every inspection in this demo starts as a request that already exists in Accela. InspectIQ never originates permits or inspection requests — applicants apply and cancel there, not here.",
  },
  {
    title: "2. InspectIQ adds operational intelligence",
    body: "On top of that data, InspectIQ scores assignments, detects disruptions, and proposes recovery strategies using deterministic scheduling logic — never a black box.",
  },
  {
    title: "3. Supervisors stay in control",
    body: "No recommendation applies itself. Every change follows Review → Acknowledge → Apply, with a named supervisor approving before anything moves.",
  },
  {
    title: "4. Everything syncs back, and is auditable",
    body: "Approved changes go through the Accela demo adapter and are written to a real audit trail — every actor, timestamp, and reason recorded.",
  },
];

const SCENARIOS = [
  {
    title: "Simulate inspector absence",
    body: "Marks Michael Rodriguez absent and walks through the full recovery flow: impact review, three real recovery strategies (A/B/C), review and approval, and Accela sync.",
  },
  {
    title: "Add emergency inspection",
    body: "Injects a real P1 structural request and finds the genuinely eligible, lowest-impact inspector to insert it into — computed live, not scripted.",
  },
  {
    title: "Simulate 45-minute delay",
    body: "Delays an inspector's real schedule and computes whether reassignment is actually worth it. Often the right answer is restraint: keep the route, just notify the applicant.",
  },
];

export function HowItWorksScreen() {
  const strategies = getRecoveryStrategies();
  const activeInspectors = INSPECTORS.filter((i) => i.status !== "OffDuty").length;

  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header>
        <h1 className="text-page-title text-text-primary">How InspectIQ works</h1>
        <p className="mt-1 max-w-[720px] text-body text-text-secondary">
          A visual walkthrough of what this demo does and how its pieces fit together — every
          number below is read live from the same data the rest of the app uses.
        </p>
      </header>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Inspections today" value={INSPECTIONS.length} />
        <Stat label="Field inspectors" value={INSPECTORS.length} />
        <Stat label="Active today" value={activeInspectors} />
        <Stat label="Cities" value={DISTRICTS.length} />
        <Stat label="Recovery strategies" value={strategies.length} />
      </div>

      <section className="mt-6">
        <h2 className="text-section-title text-text-primary">How a disruption gets resolved</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-4">
          {CONSTRAINT_STEPS.map((step, index) => (
            <div key={step.title} className="relative rounded-lg border border-border bg-surface p-4">
              <p className="text-body-strong text-primary">{step.title}</p>
              <p className="mt-1.5 text-body text-text-secondary">{step.body}</p>
              {index < CONSTRAINT_STEPS.length - 1 && (
                <div
                  className="absolute -right-3 top-1/2 hidden h-px w-3 -translate-y-1/2 bg-border-strong lg:block"
                  aria-hidden
                />
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-section-title text-text-primary">Explore the screens</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SCREENS.map((screen) => (
            <Link
              key={screen.href}
              href={screen.href}
              className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4 transition-colors hover:border-primary hover:bg-surface-subtle"
            >
              <div className="flex items-center gap-2">
                <screen.icon size={18} strokeWidth={1.75} className="text-primary" />
                <span className="text-body-strong text-text-primary">{screen.label}</span>
              </div>
              <p className="text-body text-text-secondary">{screen.description}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="text-section-title text-text-primary">The decision model</h2>
          <p className="mt-1.5 text-body text-text-secondary">
            <span className="font-semibold text-text-primary">Hard constraints</span> are
            pass/fail and can never be overridden by scoring: missing skill or certification,
            absence, off-duty, appointment overlap, prohibited city, and the daily-time
            maximum. <span className="font-semibold text-text-primary">Soft constraints</span>{" "}
            only affect ranking, using {DEMO_SCHEDULING_POLICY.label} {DEMO_SCHEDULING_POLICY.version}
            {" "}— a configurable, non-official weighting:
          </p>
          <ul className="mt-3 space-y-1.5">
            {Object.entries(DEMO_SCHEDULING_POLICY.weights).map(([key, weight]) => (
              <li key={key} className="flex items-center justify-between text-body text-text-secondary">
                <span className="capitalize">{key.replace(/([A-Z])/g, " $1").trim()}</span>
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-24 overflow-hidden rounded-full bg-neutral-bg">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${weight * 2}%` }} />
                  </span>
                  <span className="w-6 text-right text-metadata text-text-muted">{weight}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-lg border border-border bg-surface p-4">
          <h2 className="text-section-title text-text-primary">Three real recovery strategies</h2>
          <ul className="mt-2 flex flex-col gap-2.5">
            {strategies.map((strategy) => (
              <li key={strategy.id} className="rounded-md border border-border px-3 py-2">
                <p className="text-body-strong text-text-primary">{strategy.label}</p>
                <p className="text-metadata text-text-muted">{strategy.objective}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-section-title text-text-primary">Try the demo scenarios</h2>
        <p className="mt-1 text-body text-text-secondary">
          Open <span className="font-semibold text-text-primary">Demo scenarios</span> in the top
          bar from any screen to trigger these live — every number that follows is computed for
          real, not pre-scripted.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
          {SCENARIOS.map((scenario) => (
            <div key={scenario.title} className="rounded-lg border border-border bg-surface p-4">
              <p className="text-body-strong text-text-primary">{scenario.title}</p>
              <p className="mt-1.5 text-body text-text-secondary">{scenario.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6 mb-2 rounded-lg border border-border bg-surface-subtle p-4">
        <div className="flex items-center gap-2">
          <ClipboardCheck size={18} strokeWidth={1.75} className="text-primary" />
          <h2 className="text-section-title text-text-primary">Architecture in one line</h2>
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-body text-text-secondary">
          <span className="rounded-md border border-border bg-surface px-2.5 py-1">Accela demo adapter</span>
          <span aria-hidden>→</span>
          <span className="rounded-md border border-border bg-surface px-2.5 py-1">InspectIQ operational services</span>
          <span aria-hidden>→</span>
          <span className="rounded-md border border-border bg-surface px-2.5 py-1">Supervisor-approved updates</span>
        </p>
        <p className="mt-2 flex items-center gap-1.5 text-metadata text-text-muted">
          <CheckCircle2 size={14} strokeWidth={2} className="text-success" />
          Demonstration environment — synthetic data. See <code className="text-text-secondary">README.md</code> for
          the full milestone-by-milestone build history and every documented deviation.
        </p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="h-[72px] rounded-lg border border-border bg-surface px-4 shadow-[var(--shadow-card)]">
      <div className="flex h-full flex-col justify-center">
        <span className="text-label text-text-secondary">{label}</span>
        <span className="text-page-title mt-0.5 text-text-primary">{value}</span>
      </div>
    </div>
  );
}
