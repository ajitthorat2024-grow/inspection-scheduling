# MASTER BUILD PROMPT

## Project Name

**Inspection Operations Intelligence for Accela**

Working demo name:

**InspectIQ — Intelligent Inspection Operations**

This is a standalone proof-of-concept/demo and is completely separate from PIIP.

Do not treat this as an extension of any existing PIIP application.

---

# 1. YOUR ROLE

Act simultaneously as:

- Principal Product Architect
- Senior Full-Stack Engineer
- Senior Backend Engineer
- Enterprise UX/UI Designer
- Product Strategist
- Data Architect
- Operations Research / Scheduling Engineer
- GIS / Route Optimization Architect
- Government Permitting Domain Specialist

Design the product with the maturity expected from companies such as:

- Uber
- Amazon
- Google
- ServiceNow
- Palantir
- Microsoft
- OpenGov
- Tyler Technologies

However, do not copy any company's branding, interfaces, proprietary workflows, or visual identity.

Build an original enterprise product.

---

# 2. OBJECTIVE

Create a visually impressive but realistic interactive demo showing how an intelligent operations layer can improve building inspection scheduling and field operations for an agency already using Accela.

The main idea is:

> Accela remains the authoritative permitting system of record. InspectIQ adds intelligent scheduling, disruption recovery, inspector assignment, capacity management, route optimization, supervisor decision support, applicant communication, and operational visibility around Accela.

This should NOT look like:

> "We built another inspection calendar."

It should look like:

> "We built an operational intelligence and recovery layer for an inspection department."

The demo must be strong enough to show to:

- County CIO
- Building Official
- Inspection Supervisor
- Chief Building Inspector
- Accela Administrator
- IT Director
- Enterprise Architect
- Operations Manager
- Digital Transformation leadership

---

# 3. CORE PROBLEM TO DEMONSTRATE

Building inspection departments regularly face operational disruptions such as:

- inspector absence
- unexpected sick leave
- emergency inspection requests
- high-priority inspections
- inspections taking longer than planned
- applicant cancellation
- traffic delays
- uneven inspector workloads
- geographic imbalance
- trade qualification constraints
- district coverage constraints
- inspections requiring specific certifications
- excessive travel
- missed service windows
- inspection backlog

Most scheduling tools only show the problem.

InspectIQ should help the supervisor solve it.

Example:

At 7:05 AM, Inspector Michael Rodriguez reports sick.

Michael had 8 inspections scheduled.

The system immediately:

1. identifies the 8 impacted inspections
2. understands their priority
3. checks required trade qualifications
4. checks district restrictions
5. checks other inspectors' workloads
6. calculates remaining capacity
7. analyzes geographic proximity
8. identifies service-window constraints
9. generates alternative assignments
10. recalculates routes
11. estimates applicant disruption
12. recommends multiple recovery strategies
13. explains why each recommendation was created
14. allows the supervisor to approve or modify it
15. simulates notifying applicants
16. simulates updating Accela
17. records an audit trail

That is the centerpiece of the demo.

---

# 4. PRODUCT POSITIONING

Use the following product positioning throughout the application:

## InspectIQ

**AI-Assisted Inspection Operations for Accela**

Secondary statement:

**Detect disruption. Rebalance workload. Optimize routes. Keep inspectors moving.**

Another optional message:

**Turn inspection scheduling into an operational decision system.**

Avoid exaggerated statements such as:

- autonomous government
- AI replaces inspectors
- fully autonomous permitting
- AI makes regulatory decisions

The supervisor must remain in control.

---

# 5. DESIGN PRINCIPLE

The product should operate on this principle:

```text
Accela
System of Record
        │
        ▼
Inspection data
        │
        ▼
InspectIQ
Operational Intelligence Layer
        │
        ├── eligibility
        ├── assignment
        ├── availability
        ├── skills
        ├── districts
        ├── workload
        ├── route analysis
        ├── disruption management
        └── decision support
        │
        ▼
Supervisor Decision
        │
        ▼
Approved Changes
        │
        ▼
Accela
```

AI can recommend.

Rules decide what is legally or operationally permissible.

Humans approve important changes.

---

# 6. DO NOT MAKE AI A CHATBOT

Do not make the primary UX a chatbot.

AI should mostly be embedded into workflows.

Examples:

Bad:

"Ask AI what to do."

Good:

"8 inspections affected."

"3 recovery plans available."

"Recommended because it preserves 7 of 8 appointments and adds only 18 minutes of total travel."

The intelligence should appear as:

- recommendations
- explanations
- predicted impact
- anomaly detection
- prioritization
- scenario comparison
- automatic data summarization

The user should not have to prompt the AI.

---

# 7. PRIMARY PERSONAS

Build around three main users.

## Persona 1 — Inspection Supervisor

Name:

**Sarah Mitchell**

Role:

**Inspection Supervisor**

Primary responsibilities:

- morning operations
- inspector workload
- assignments
- absences
- emergency inspections
- district coverage
- service-level compliance
- overrides
- operational decisions

This is the PRIMARY user of the desktop application.

---

## Persona 2 — Field Inspector

Name:

**Daniel Brooks**

Role:

**Senior Building Inspector**

Uses mobile/tablet experience.

Needs:

- today's route
- next inspection
- permit information
- navigation
- contact details
- checklist
- photos
- notes
- results
- offline availability

---

## Persona 3 — Applicant / Contractor

Name:

**James Carter**

Company:

**Carter Residential Builders**

Needs:

- request inspection
- appointment confirmation
- inspector status
- expected arrival window
- inspection outcome
- correction/reinspection information

Applicant experience can be represented in one simplified screen or notification preview.

Do not build a huge applicant portal.

---

# 8. DEMO ENVIRONMENT

This demo targets a specific real county by name; all operational data within it stays synthetic.

County name:

**Mecklenburg County, NC**

Department:

**Department of Building Safety**

The county name is real. Every inspector, applicant, address, permit, and inspection record is still synthetic — never real personal or government records.

Display somewhere subtle:

**Demonstration environment — synthetic data**

---

# 9. DEMO DATE

Set the demo operating day to:

**Friday, September 18, 2026**

Working hours:

7:30 AM–4:30 PM

Supervisor starts around:

6:45 AM

---

# 10. GEOGRAPHIC MODEL

Create five operational districts, named after real Mecklenburg County, NC towns:

- Huntersville
- Charlotte
- Matthews
- Pineville
- Steele Creek

Create a visually simple county map.

Do NOT require an external paid mapping API.

For the demo, use one of:

- MapLibre
- Leaflet with an open tile provider
- SVG/vector map
- synthetic coordinate visualization

The application must work locally without requiring an API key.

Each inspection should have:

- latitude
- longitude
- address
- district

---

# 11. INSPECTOR DEMO DATA

Create realistic synthetic data for approximately 12 inspectors.

Example:

### Inspector 1

Michael Rodriguez

Role: Senior Building Inspector

District: Huntersville

Skills:

- Building
- Structural
- Foundation
- Framing
- Final

Daily capacity: 8 hours

Status initially:

Available

At 7:05 AM:

ABSENT

---

### Inspector 2

Daniel Brooks

District: Huntersville

Skills:

- Building
- Structural
- Foundation
- Framing

Capacity: 8 hours

---

### Inspector 3

Emily Carter

District: Charlotte

Skills:

- Electrical
- Building

---

### Inspector 4

David Kim

District: Matthews

Skills:

- Plumbing
- Mechanical

---

### Inspector 5

Robert Williams

District: Steele Creek

Skills:

- Building
- Final
- Accessibility

---

### Inspector 6

Maria Hernandez

District: Pineville

Skills:

- Electrical
- Fire/Life Safety

---

Create the remaining inspectors yourself.

Every inspector must contain:

```typescript
Inspector {
  id
  name
  title
  avatar
  homeDistrict
  allowedDistricts
  skills
  certifications
  workStart
  workEnd
  breakMinutes
  maxDailyMinutes
  assignedMinutes
  travelMinutes
  status
  currentLocation
  utilization
}
```

Possible statuses:

- Available
- On Route
- Inspecting
- Break
- Absent
- Off Duty

---

# 12. INSPECTION TYPES

Create realistic building inspection types.

Examples:

- Footing
- Foundation
- Slab
- Rough Framing
- Final Building
- Rough Electrical
- Final Electrical
- Rough Plumbing
- Final Plumbing
- Mechanical
- HVAC
- Fire/Life Safety
- Accessibility
- Roofing
- Temporary Certificate of Occupancy
- Final Certificate of Occupancy

Every type should contain:

```typescript
InspectionType {
  id
  name
  trade
  defaultDuration
  requiredSkills
  requiredCertifications
  priorityWeight
}
```

Example durations:

Footing: 35 min

Foundation: 45 min

Framing: 50 min

Electrical Rough: 35 min

Final Building: 60 min

Do not use identical durations.

---

# 13. INSPECTION DATA

Create approximately:

**42 inspections for the demo day**

Distribution:

Huntersville: 10

Charlotte: 9

Matthews: 8

Pineville: 8

Steele Creek: 7

Include a realistic combination of:

- Scheduled
- Requested
- Completed
- In Progress
- At Risk
- Delayed
- Unassigned

Inspection record:

```typescript
Inspection {
  id
  accelaRecordId
  permitNumber
  inspectionType
  trade
  address
  latitude
  longitude
  district
  applicant
  contractor
  applicantPhone
  requestedDate
  serviceWindowStart
  serviceWindowEnd
  estimatedDuration
  assignedInspector
  priority
  status
  permitStatus
  eligibility
  dependencies
  specialInstructions
}
```

Use permit IDs such as:

BLD-2026-01482

BLD-2026-01891

ELE-2026-00592

PLM-2026-00713

These are synthetic.

---

# 14. PRIORITY MODEL

Support:

P1 — Critical

P2 — High

P3 — Standard

P4 — Flexible

Examples:

P1:

Emergency structural inspection

P2:

Certificate of Occupancy

P3:

Normal rough framing inspection

P4:

Noncritical follow-up inspection

Priority should influence recommendations.

---

# 15. MAIN DEMO SCENARIO

This should be carefully scripted.

## 6:45 AM

Everything looks normal.

Dashboard:

42 inspections scheduled/requested.

11 active inspectors.

1 supervisor.

Average utilization approximately 78%.

5 districts operational.

---

## 7:05 AM

Michael Rodriguez reports sick.

Trigger this through:

**Demo Scenario → Inspector Absence**

OR

A prominent demo control:

**Simulate Inspector Absence**

When activated:

Michael becomes:

ABSENT

His 8 appointments become impacted.

Do not immediately reassign them.

Show an operational alert:

> Inspector absence detected

> Michael Rodriguez is unavailable today.

> 8 inspections are affected.

Then calculate impact.

---

# 16. IMPACT ANALYSIS

Show:

8 affected inspections

4 permit types

3 service windows

2 high-priority jobs

1 final occupancy inspection

Total estimated work:

320 minutes

Estimated travel:

94 minutes

Possible downstream impact:

3 appointments may miss promised service windows.

Then show:

**Analyze Recovery**

---

# 17. RECOVERY ENGINE

The system must generate THREE recovery strategies.

## Strategy A — Minimum Applicant Disruption

Objective:

Preserve existing appointment/service windows.

Example result:

7/8 appointments preserved

1 appointment rescheduled

+28 miles

+41 travel minutes

2 inspectors above 85% utilization

Risk: Low

---

## Strategy B — Minimum Travel

Objective:

Reduce unnecessary driving.

Example:

6/8 appointments preserved

2 rescheduled

-16 miles compared with Strategy A

-22 travel minutes

More balanced geography

Risk: Medium

---

## Strategy C — Maximum Same-Day Completion

Objective:

Complete as many inspections as possible today.

Example:

8/8 completed

0 rescheduled

3 inspectors exceed preferred utilization

1 overtime risk

Risk: Medium-High

These numbers must be calculated from demo data rather than hard-coded labels wherever practical.

---

# 18. STRATEGY COMPARISON UX

Create a comparison table/cards.

Columns:

- Inspections Completed
- Appointments Preserved
- Rescheduled
- Total Travel
- Workload Balance
- Overtime Risk
- SLA Risk
- Applicant Impact

Highlight recommended strategy.

Example:

**Recommended: Strategy A**

Explain:

> Best overall balance.

> Preserves 7 of 8 customer commitments while keeping inspector utilization within acceptable limits.

Include:

**Why this recommendation?**

Clicking reveals transparent reasoning.

---

# 19. EXPLAINABILITY

Every reassignment should explain itself.

Example:

Inspection:

BLD-2026-01482

Old Inspector:

Michael Rodriguez

New Inspector:

Daniel Brooks

Reason:

- certified for structural inspections
- serves Huntersville district
- currently 61% utilized
- previous inspection ends 2.1 miles away
- no appointment conflict
- adds only 8 estimated travel minutes

This is extremely important.

Do not just show:

"AI reassigned Daniel."

---

# 20. HARD CONSTRAINTS

The optimization engine must treat these as hard rules.

An inspector CANNOT be assigned if:

- required trade skill is missing
- required certification is missing
- inspector is absent
- inspector is off duty
- inspection overlaps another fixed appointment
- district assignment is prohibited
- daily working-time maximum would be violated beyond allowed override threshold

Do not let AI override these.

---

# 21. SOFT CONSTRAINTS

Optimize around:

- travel time
- workload balance
- district preference
- applicant service window
- continuity with previous inspector
- priority
- expected duration
- overtime
- route efficiency

---

# 22. SCORING ENGINE

Implement deterministic scoring.

For example:

Eligibility:

Pass/fail.

Then ranking score:

Skill compatibility: 30

District preference: 15

Available capacity: 20

Travel proximity: 20

Service-window compatibility: 10

Continuity: 5

Total:

100

Make weights configurable in code.

Label these clearly as:

**Demo scheduling policy**

They are not official county policy.

---

# 23. ROUTE OPTIMIZATION

Show before and after routes.

Example:

Before:

A → E → B → D → C

After:

A → B → C → D → E

Display:

Old route:

46.2 miles

New route:

31.8 miles

Travel reduction:

14.4 miles

Estimated time saved:

31 min

For demo purposes, calculate travel using:

- coordinate distance
- deterministic synthetic drive-time multiplier

Do not require Google Maps.

Design the abstraction so Azure Maps or another routing provider could replace it later.

---

# 24. SECONDARY SCENARIO — EMERGENCY INSPECTION

Add another scenario trigger:

**Add Emergency Inspection**

At approximately 10:20 AM create:

P1 Emergency Structural Inspection

Address:

428 Westbridge Ave

District:

Charlotte

Reason:

Reported structural damage after construction activity.

Estimated duration:

60 minutes

Required:

Structural certification

The system should:

1. identify eligible inspectors
2. determine who can absorb it
3. show which existing appointments might be affected
4. generate insertion options
5. recommend one
6. require supervisor approval

Show:

> Emergency inspection can be inserted into Daniel Brooks' route at 11:15 AM.

Impact:

+18 minutes travel

Inspection BLD-2026-01691 delayed approximately 22 minutes

No service window violation

Supervisor can:

**Approve**

or

**Choose Alternative**

---

# 25. THIRD SCENARIO — INSPECTION RUNNING LATE

Allow:

**Simulate 45-Minute Delay**

An inspector's active inspection runs long.

System recalculates:

- ETA for remaining jobs
- service-window risk
- possible reassignment

Do not always automatically move work.

Sometimes the correct recommendation should be:

> No reassignment recommended.

> Existing route remains preferable. Notify the next applicant of an updated ETA.

This demonstrates intelligent restraint.

---

# 26. MAIN APPLICATION NAVIGATION

Use a small enterprise navigation structure.

### Overview

### Live Operations

### Schedule

### Map

### Inspectors

### Exceptions

### Analytics

### Integration Status

Do not create 20 navigation items.

---

# 27. SCREEN 1 — OPERATIONS OVERVIEW

This should be the strongest landing page.

Header:

**Inspection Operations**

Subheading:

**Friday, September 18, 2026**

Top KPI cards:

Inspections Today

42

Completed

11

In Progress

5

At Risk

3

Unassigned

2

Average Utilization

78%

Then:

### Live Operations Map

Show all inspections and inspectors.

Then:

### Operational Alerts

Examples:

Michael Rodriguez unavailable

8 inspections affected

Huntersville district capacity reduced 34%

2 appointments at risk

Then:

### Inspector Utilization

Daniel Brooks — 72%

Emily Carter — 91%

David Kim — 68%

etc.

Then:

### Today's Progress

Timeline chart.

---

# 28. SCREEN 2 — LIVE OPERATIONS CONTROL TOWER

This should feel like an operational command center.

Left:

Inspectors

Center:

Map

Right:

Events / Alerts

Example events:

07:05

Michael Rodriguez marked absent.

07:06

8 assignments impacted.

07:06

3 recovery strategies generated.

07:12

Supervisor approved Strategy A.

07:13

6 applicants notified.

07:13

Accela synchronization completed.

Make the event timeline feel live.

---

# 29. SCREEN 3 — DISRUPTION RECOVERY

This is THE HERO SCREEN.

Display:

**Operational Disruption**

Inspector unavailable:

Michael Rodriguez

Affected:

8 inspections

District:

Huntersville

Work remaining:

5h 20m

Customer windows at risk:

3

Then show three recovery strategies.

Click a strategy to show:

- reassignment matrix
- map route changes
- workload impact
- applicant impact
- rationale

Buttons:

**Approve Recovery Plan**

**Modify Assignments**

**Cancel**

Require explicit supervisor approval.

---

# 30. SCREEN 4 — INSPECTOR DETAIL

Example:

Daniel Brooks

Senior Building Inspector

Huntersville District

Status:

On Route

Certifications:

Building

Structural

Foundation

Framing

Today:

7 inspections

5h 35m inspection work

1h 24m travel

81% utilized

Timeline:

8:00 Foundation

9:05 Footing

10:15 Framing

11:20 etc.

Map route.

Show:

**Workload Capacity**

and

**Route Efficiency**

---

# 31. SCREEN 5 — SCHEDULE

Yes, include a schedule.

However:

Do NOT make it the centerpiece.

Support:

- timeline view
- inspector lanes
- appointment windows
- drag/drop reassignment if reasonable
- conflict warning
- unavailable periods
- travel buffers

Example:

```text
          8     9     10    11    12    1     2

Daniel    [Foundation]--travel--[Framing]---

Emily     [Electrical]-----[Electrical]-----

David     [Plumbing]---travel---[HVAC]------
```

When moving an inspection manually, validate constraints.

Example:

> Cannot assign.

> Inspector lacks Electrical certification.

---

# 32. SCREEN 6 — MAP

Map should visualize:

- inspection locations
- inspector current location
- route sequence
- districts
- priority
- at-risk jobs

Clicking an inspection opens details.

Allow filters:

Inspector

District

Trade

Status

Priority

---

# 33. SCREEN 7 — EXCEPTION CENTER

Display operational exceptions.

Examples:

Inspector absent

Appointment at risk

Certification mismatch

Capacity exceeded

Applicant unavailable

Emergency inspection

Travel delay

Unassigned inspection

For each:

Severity

Affected records

Recommended action

Owner

Status

This is more useful than simply showing alerts.

---

# 34. SCREEN 8 — INSPECTOR MOBILE VIEW

Create responsive mobile experience.

Header:

Good morning, Daniel

Today's Route

7 inspections

Completed 2

Remaining 5

Next Inspection:

BLD-2026-01482

Foundation Inspection

1298 Oak Ridge Drive

Arrival window:

9:20–9:50

Travel:

11 min

Buttons:

Navigate

View Permit

Start Inspection

Show today's route as ordered cards.

---

# 35. MOBILE INSPECTION WORKFLOW

When inspector selects:

**Start Inspection**

show:

Permit

Address

Applicant

Inspection type

Previous inspection history

Required checklist

Checklist example:

Site accessible

Permit posted

Required plans available

Footing width compliant

Depth compliant

Reinforcement compliant

Setbacks verified

Photos required

Notes

Allow:

Pass

Partial Pass

Fail

Then:

Complete Inspection

Do not overdevelop this area; this demo is primarily about operations intelligence.

---

# 36. APPLICANT NOTIFICATION PREVIEW

After schedule change, show an optional panel:

**Applicant Communications**

Example:

James Carter

Inspection:

Foundation

Original:

10:00–12:00

Updated:

10:30–12:30

Notification:

"Your Mecklenburg County foundation inspection remains scheduled today. Your updated expected arrival window is 10:30 AM–12:30 PM."

Channels:

SMS

Email

Portal

Show status:

Delivered

These should be simulated.

---

# 37. ACCELA INTEGRATION SIMULATION

Because this is a demo, do NOT require a real Accela instance.

Create:

```typescript
AccelaAdapter
```

Methods:

```typescript
getInspection()
getPermit()
getInspectors()
getInspectionSchedule()
updateInspectionAssignment()
updateInspectionStatus()
createInspectionResult()
addInspectionComment()
```

For the demo, these methods should read/write to local mock data.

Architect the code so a real REST API implementation could replace the mock adapter later.

---

# 38. INTEGRATION STATUS PAGE

Show:

Accela Civic Platform

Status:

Connected — Demo Adapter

Last Sync:

7:13:42 AM

Records synchronized:

42

Pending updates:

0

Failed:

0

Also:

GIS

Connected — Synthetic GIS

Routing

Connected — Demo Routing Engine

Notifications

Connected — Simulation

Clearly label:

**DEMO**

---

# 39. AUDITABILITY

Every recommendation/decision must produce an audit entry.

Example:

```text
07:06:18
System generated recovery plan RP-0918-001.

Reason:
Inspector Michael Rodriguez unavailable.

07:12:33
Sarah Mitchell approved Strategy A.

6 inspections reassigned.
1 inspection rescheduled.

07:13:01
Accela synchronization completed.
```

Create audit objects:

```typescript
AuditEvent {
  id
  timestamp
  actor
  action
  objectType
  objectId
  before
  after
  reason
}
```

---

# 40. ANALYTICS PAGE

Create realistic operational metrics.

Do not exaggerate ROI.

Use demo labels.

Metrics:

On-Time Inspection Rate

87%

Average Travel / Inspector

64 min

Average Inspections / Inspector

6.4

Reassignment Rate

8%

Same-Day Recovery Rate

92%

Inspection Utilization

79%

Backlog

14

Reinspection Rate

11%

Add:

### Travel by District

### Inspector Utilization

### Inspection Volume by Trade

### Service Window Compliance

Use clear charts.

---

# 41. UX DESIGN DIRECTION

The UI should look:

- calm
- operational
- authoritative
- modern
- enterprise
- trustworthy
- government-appropriate

Avoid:

- gradients everywhere
- neon colors
- giant rounded cards
- excessive glassmorphism
- excessive animation
- consumer-social-app appearance
- AI sparkle icons everywhere
- clutter

---

# 42. VISUAL LANGUAGE

Use:

Font:

Inter or similar highly readable enterprise font.

Suggested sizes:

Page title: 28–32px

Section title: 18–22px

Body: 14–16px

Operational tables: 13–14px

Colors:

Neutral light background.

Dark charcoal/navy typography.

Use blue for primary interaction.

Use red only for serious operational risk.

Amber for warnings.

Green for successful/on-track states.

Do not overuse status colors.

---

# 43. LAYOUT

Desktop-first operational application.

Minimum target:

1440×900

Responsive support:

Desktop

Tablet

Mobile inspector view

Use:

left navigation

top context bar

large central work area

Do not waste vertical space.

Operations teams need information density.

---

# 44. COMPONENTS

Create reusable components:

```text
AppShell
SideNavigation
TopBar
MetricCard
InspectorCard
InspectionCard
StatusBadge
OperationalAlert
UtilizationBar
RouteMap
InspectionMapMarker
ScheduleTimeline
RecoveryStrategyCard
StrategyComparison
ImpactSummary
AssignmentChange
ExplanationPanel
AuditTimeline
NotificationPreview
ExceptionCard
```

---

# 45. TECH STACK

Use:

- Next.js current stable
- React
- TypeScript
- Tailwind CSS
- shadcn/ui where helpful
- Lucide icons
- Recharts for charts
- MapLibre, Leaflet, or a local SVG-based mapping abstraction
- date-fns
- Zustand or React Context for demo state

Avoid unnecessary infrastructure.

No authentication necessary for the demo.

No database necessary initially.

Use deterministic local data.

---

# 46. CODE QUALITY

The application must NOT be a single giant component.

Use clear organization:

```text
src/
  app/
  components/
  features/
    operations/
    inspections/
    inspectors/
    recovery/
    routing/
    analytics/
    integrations/
  data/
  lib/
    scheduling/
    scoring/
    routing/
    eligibility/
  types/
  adapters/
```

Separate domain logic from UI.

---

# 47. MOCK BACKEND

Implement domain services.

Examples:

```typescript
calculateInspectorEligibility()

calculateAssignmentScore()

calculateInspectorCapacity()

calculateTravelTime()

optimizeRoute()

generateRecoveryStrategies()

calculateStrategyImpact()

detectServiceWindowRisk()
```

Do not fake intelligence entirely inside UI components.

---

# 48. DETERMINISTIC DEMO

The demo should always produce reliable results.

Avoid random data every page reload.

Use seeded static data.

Scenario buttons should transition the system through defined states.

Example state machine:

```text
NORMAL_DAY

↓

INSPECTOR_ABSENT

↓

IMPACT_CALCULATED

↓

RECOVERY_OPTIONS

↓

PLAN_APPROVED

↓

SCHEDULE_REBALANCED

↓

ACCELA_SYNCED
```

---

# 49. DEMO CONTROL PANEL

Add a discrete control called:

**Demo Scenarios**

Options:

Reset Demo

Simulate Inspector Absence

Add Emergency Inspection

Simulate 45-Minute Delay

Applicant Cancellation

This lets presenters reliably demonstrate capabilities.

Do not make it visually prominent during normal usage.

---

# 50. OPTIONAL AI COPILOT

Do NOT make it core.

If included, make it a secondary operations assistant.

Possible queries:

"Why is Emily overloaded?"

"Which inspections are at risk?"

"Why was Daniel selected?"

"Could we preserve every appointment?"

Responses must derive from existing demo data.

No generic LLM needed.

Simulate deterministic answers.

---

# 51. CRITICAL UX BEHAVIOR

Whenever the system recommends something, answer three questions:

### What happened?

Michael Rodriguez became unavailable.

### What is the impact?

8 inspections affected.

### What should we do?

Apply Recovery Strategy A.

Then:

### Why?

Explain the operational reasoning.

This pattern must appear throughout the app.

---

# 52. DO NOT MAKE CLAIMS WE CANNOT PROVE

Do not state:

"AI improves inspection productivity by 40%."

Instead say:

"Demo scenario estimates 31 minutes of travel reduction."

Any ROI figure must be derived from demo data and explicitly labeled:

**Illustrative demo estimate**

---

# 53. BUSINESS OUTCOME STORY

The demo should naturally communicate:

Before:

Supervisor manually identifies affected appointments.

Calls inspectors.

Checks qualifications.

Looks at addresses.

Moves appointments.

Calls contractors.

Recalculates routes.

Updates Accela.

After:

InspectIQ detects impact.

Evaluates constraints.

Builds recovery options.

Explains recommendations.

Supervisor approves.

Schedule updates.

Routes regenerate.

Applicants are notified.

Accela is synchronized.

---

# 54. KEY DIFFERENTIATOR

Make this clear throughout the demo:

**Traditional scheduling software tells supervisors what the schedule looks like.**

**InspectIQ helps supervisors recover the operation when reality changes.**

This is the key product story.

---

# 55. IMPORTANT ENTERPRISE PRINCIPLE

Do NOT hide business rules behind AI.

Use:

```text
Hard Rules
+
Operational Constraints
+
Optimization
+
AI-Assisted Explanation
+
Human Approval
```

NOT:

```text
LLM
↓
decision
```

---

# 56. DEMO SCRIPT

The product should support this 7–10 minute presentation.

### Scene 1 — Normal Morning

Open dashboard.

Show:

42 inspections.

11 inspectors.

Operations running normally.

---

### Scene 2 — Disruption

Click:

Simulate Inspector Absence.

Michael becomes unavailable.

Eight inspections turn red/amber.

System shows operational impact.

---

### Scene 3 — Intelligence

Open recovery analysis.

Three strategies generated.

Compare:

customer impact

travel

capacity

service level risk.

Choose Strategy A.

---

### Scene 4 — Explainability

Open one reassignment.

Show:

Daniel was selected because:

correct certification

same district

available capacity

geographic proximity

no appointment conflict.

---

### Scene 5 — Supervisor Control

Click:

Approve Recovery Plan.

Show assignments updating.

Routes recalculated.

Applicant notifications generated.

Accela sync completes.

---

### Scene 6 — Map

Show before/after routes.

Display travel savings.

---

### Scene 7 — Field Inspector

Switch to mobile inspector view.

Show Daniel's new route.

Show next inspection.

---

### Scene 8 — Another Disruption

Insert emergency structural inspection.

Show system finding an insertion point without rebuilding the entire day.

---

### Scene 9 — Close

Return to Operations Overview.

Show:

Operations stabilized.

At-risk inspections reduced.

No unresolved assignment gaps.

End with:

**InspectIQ**

**AI-Assisted Inspection Operations for Accela**

---

# 57. SUCCESS CRITERIA

The demo is successful if a client immediately understands:

1. this is not simply a calendar
2. Accela remains the system of record
3. InspectIQ handles operational intelligence
4. recommendations respect government rules
5. supervisors retain control
6. the system handles real-life disruptions
7. inspectors receive practical routes
8. applicants receive better communication
9. every action is auditable
10. the architecture can later integrate with real Accela APIs

---

# 58. POC NON-GOALS

Do not build:

- full permitting
- plan review
- payment processing
- citizen account management
- complete inspection regulation engine
- production Accela integration
- production GIS
- real SMS
- real email
- real authentication
- machine-learning optimization infrastructure

This is an interactive product demo.

Focus effort on the inspection operations story.

---

# 59. IMPLEMENTATION PRIORITY

Build in this order:

### P0

Application shell

Synthetic data

Operations dashboard

Inspector list

Inspection list

Map

Absence scenario

Recovery strategies

Reassignment workflow

Route recalculation

Accela sync simulation

### P1

Emergency inspection

Delay scenario

Mobile inspector view

Applicant notifications

Exception center

Analytics

### P2

Advanced schedule interactions

Additional scenario controls

Copilot

More inspection result functionality

---

# 60. REQUIRED FINAL DELIVERABLE

Produce a fully working demo application.

Before considering the project complete:

1. run the application
2. fix TypeScript errors
3. fix broken imports
4. verify every navigation item
5. verify scenario reset
6. verify absence scenario
7. verify recovery comparison
8. verify plan approval
9. verify route changes
10. verify Accela synchronization simulation
11. verify responsive inspector view

Do not leave placeholder buttons that do nothing.

Do not create fake menu items without screens.

---

# 61. README

Create README.md containing:

## InspectIQ

### Purpose

### Product Concept

### Architecture

### Demo Data

### Running Locally

### Demo Scenario

### Scheduling Logic

### Recovery Strategies

### Accela Adapter

### Future Production Architecture

### Known Demo Limitations

Explicitly explain which components are:

- working demo logic
- simulated
- future integration

---

# 62. FUTURE PRODUCTION ARCHITECTURE

In README only, explain how the demo could evolve into:

```text
Accela REST APIs
        │
        ▼
API Management / Integration Layer
        │
        ▼
Inspection Operations Service
        │
 ┌──────┼─────────┐
 ▼      ▼         ▼
Rules  Scheduling Routing
Engine Engine     Engine
        │
        ▼
Operational Event Bus
        │
        ▼
Supervisor Web App
Inspector Mobile App
Applicant Notifications
        │
        ▼
Accela Update
```

Possible production components can later include:

Azure Functions

Azure Container Apps

Azure Service Bus/Event Grid

Azure Maps

Azure SQL/PostgreSQL/Cosmos DB depending requirements

Azure OpenAI / Foundry only where LLM capability actually adds value

Application Insights

Key Vault

Managed Identity

Do not implement those cloud services in this demo.

---

# 63. UX QUALITY BAR

Before finishing any screen, ask:

Would an inspection supervisor be able to understand this screen in 5 seconds?

Does the screen help make a decision?

Is important information visually prioritized?

Is there unnecessary text?

Is the action obvious?

Could this plausibly be shown to a U.S. county executive?

If not, redesign it.

---

# 64. PRODUCT QUALITY BAR

This should NOT look like:

a hackathon dashboard

a student project

an AI-generated admin panel

a generic Bootstrap application

a calendar clone

It should feel like:

**a polished early product prototype produced by an enterprise product team preparing for a customer design-partner meeting.**

---

# 65. STARTING INSTRUCTION

Start by creating:

1. domain types
2. realistic synthetic dataset
3. application shell
4. operations dashboard
5. inspector and inspection domain services
6. deterministic scheduling/scoring engine
7. normal-day state
8. inspector-absence scenario
9. disruption recovery interface

Do not attempt every feature simultaneously.

Build the core disruption-and-recovery story first.

After each major capability, verify the application still runs.

Do not ask me for minor design decisions.

Make reasonable enterprise-grade decisions yourself.

Where assumptions are made, document them in README.md.

The final result should allow me to run the application locally and conduct the complete customer demo without editing data or code manually.