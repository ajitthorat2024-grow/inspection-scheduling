"use client";

import {
  ArrowRight,
  BookOpenCheck,
  FileCheck2,
  Lock,
  MessageCircleMore,
  ScanText,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
  type LucideIcon,
} from "lucide-react";

type TechLabel = "RAG" | "SLM" | "OCR + SLM + RAG";

interface Capability {
  title: string;
  tech: TechLabel;
  icon: LucideIcon;
  description: string;
  footer: string;
}

const CAPABILITIES: Capability[] = [
  {
    title: "Permit readiness",
    tech: "RAG",
    icon: FileCheck2,
    description: "Shows missing items and the next action using approved County guidance.",
    footer: "Source-backed guidance",
  },
  {
    title: "Document pre-check",
    tech: "OCR + SLM + RAG",
    icon: ScanText,
    description: "Reads, classifies, and checks documents against the relevant checklist.",
    footer: "AI flags; staff confirm",
  },
  {
    title: "Inspector guidance",
    tech: "RAG",
    icon: BookOpenCheck,
    description: "Brings the applicable checklist, permit condition, or policy to the field.",
    footer: "Approved source attached",
  },
  {
    title: "Inspection recovery",
    tech: "SLM",
    icon: MessageCircleMore,
    description: "Explains the rule and optimizer recommendation in plain English.",
    footer: "Supervisor approves the plan",
  },
  {
    title: "Applicant updates",
    tech: "SLM",
    icon: Send,
    description: "Drafts a clear status or schedule-change message after approval.",
    footer: "Workflow controls sending",
  },
  {
    title: "Exception handling",
    tech: "RAG",
    icon: ShieldAlert,
    description: "Retrieves the policy that applies to an absence, delay, or escalation.",
    footer: "Policy informs the action",
  },
];

const TECH_BADGE_CLASSES: Record<TechLabel, string> = {
  RAG: "bg-[var(--info-bg)] text-[var(--info-text)]",
  SLM: "bg-[#F1EAFB] text-[#6D28D9]",
  "OCR + SLM + RAG": "bg-[#E3F5F1] text-[#0F766E]",
};

type StageTone = "blue" | "green" | "amber";

const STAGE_STYLES: Record<StageTone, { card: string; icon: string; title: string }> = {
  blue: {
    card: "border-primary/15 bg-[var(--info-bg)]",
    icon: "bg-white text-primary",
    title: "text-primary",
  },
  green: {
    card: "border-success/20 bg-[var(--success-bg)]",
    icon: "bg-white text-success",
    title: "text-success",
  },
  amber: {
    card: "border-warning/20 bg-[var(--warning-bg)]",
    icon: "bg-white text-warning",
    title: "text-warning",
  },
};

export function AICapabilitiesScreen() {
  return (
    <div className="mx-auto min-[1600px]:max-w-[1760px]">
      <header className="flex flex-col items-start gap-3 py-1">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-surface-selected px-3 py-1 text-label font-semibold uppercase tracking-wide text-primary">
          <Sparkles size={13} strokeWidth={2} />
          Responsible AI for County operations
        </span>
        <h1 className="max-w-[820px] text-[28px] font-bold leading-[1.2] text-text-primary sm:text-[34px]">
          AI helps the County move faster—without making County decisions.
        </h1>
        <p className="max-w-[680px] text-body text-text-secondary">
          Every capability clearly shows the technology being used, while rules and authorized staff
          remain accountable for decisions.
        </p>
      </header>

      <section className="mt-6 flex flex-col items-stretch gap-3 md:flex-row md:items-stretch">
        <StageCard
          icon={Sparkles}
          title="AI understands"
          lines={["RAG finds approved guidance", "SLM creates clear language"]}
          tone="blue"
        />
        <div className="hidden shrink-0 items-center justify-center md:flex">
          <ArrowRight size={20} strokeWidth={2} className="text-border-strong" aria-hidden />
        </div>
        <StageCard
          icon={ShieldCheck}
          title="Rules validate"
          lines={["Requirements · constraints", "Risk · recovery options"]}
          tone="green"
        />
        <div className="hidden shrink-0 items-center justify-center md:flex">
          <ArrowRight size={20} strokeWidth={2} className="text-border-strong" aria-hidden />
        </div>
        <StageCard
          icon={UserCheck}
          title="County staff decide"
          lines={["Review exceptions", "Approve important actions"]}
          tone="amber"
        />
      </section>

      <section className="mt-9">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-section-title text-text-primary">Where AI adds value</h2>
          <span className="text-metadata text-text-muted">Technology is visible on every card</span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-3">
          {CAPABILITIES.map((capability) => (
            <CapabilityCard key={capability.title} capability={capability} />
          ))}
        </div>
      </section>

      <section className="mt-7 mb-2 flex flex-col items-start gap-3 rounded-xl border border-warning/25 bg-warning-bg px-5 py-4 sm:flex-row sm:items-center">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-warning">
          <Lock size={17} strokeWidth={2} />
        </span>
        <div>
          <p className="text-body-strong text-text-primary">Always controlled</p>
          <p className="mt-0.5 text-body text-text-secondary">
            Eligibility, fees, certification checks, permit approval, and inspection outcomes stay
            with rules or authorized County staff.
          </p>
        </div>
      </section>
    </div>
  );
}

function StageCard({
  icon: Icon,
  title,
  lines,
  tone,
}: {
  icon: LucideIcon;
  title: string;
  lines: [string, string];
  tone: StageTone;
}) {
  const style = STAGE_STYLES[tone];
  return (
    <div className={`flex flex-1 flex-col gap-2 rounded-xl border p-5 ${style.card}`}>
      <span className={`flex h-10 w-10 items-center justify-center rounded-full ${style.icon}`}>
        <Icon size={19} strokeWidth={2} />
      </span>
      <p className={`text-body-strong ${style.title}`}>{title}</p>
      <div className="flex flex-col gap-0.5">
        {lines.map((line) => (
          <p key={line} className="text-body text-text-secondary">
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

function CapabilityCard({ capability }: { capability: Capability }) {
  const { title, tech, icon: Icon, description, footer } = capability;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-selected text-primary">
          <Icon size={17} strokeWidth={1.9} />
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-metadata font-semibold ${TECH_BADGE_CLASSES[tech]}`}>
          {tech}
        </span>
      </div>
      <p className="text-body-strong text-text-primary">{title}</p>
      <p className="text-body text-text-secondary">{description}</p>
      <p className="mt-auto border-t border-border pt-2.5 text-metadata text-text-muted">{footer}</p>
    </div>
  );
}
