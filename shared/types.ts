export const STAGES = [
  'New',
  'Contacted',
  'Qualified',
  'Site visit',
  'Negotiation',
  'Booked',
  'Lost',
] as const;
export type Stage = (typeof STAGES)[number];

export const SOURCES = [
  'Property portal',
  'Instagram ad',
  'Website',
  'Referral',
  'Walk-in',
  'Channel partner',
] as const;
export type Source = (typeof SOURCES)[number];

export const PROPERTY_TYPES = ['Apartment', 'Villa', 'Plot', 'Office'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const PROPERTY_STATUSES = ['Available', 'On hold', 'Booked', 'Sold'] as const;
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

export const TIMELINES = ['Immediate', 'Within 3 months', 'Later than 3 months'] as const;
export type Timeline = (typeof TIMELINES)[number];

export const LOST_REASONS = [
  'Budget too low',
  'Bought elsewhere',
  'Location not suitable',
  'Loan not approved',
  'Stopped responding',
  'Plan postponed',
] as const;
export type LostReason = (typeof LOST_REASONS)[number];

export const CHANNELS = ['Call', 'WhatsApp', 'Email'] as const;
export type Channel = (typeof CHANNELS)[number];

export const VISIT_STATUSES = ['Scheduled', 'Done', 'No-show', 'Cancelled'] as const;
export type VisitStatus = (typeof VISIT_STATUSES)[number];

export const PAYMENT_MODES = ['Bank transfer', 'Cheque', 'Home loan', 'UPI'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export type ActivityKind = 'created' | 'stage' | 'visit' | 'payment' | 'note' | Channel;

/** All timestamps are ISO 8601 strings in UTC. All money is whole rupees. */
export interface Agent {
  id: string;
  name: string;
  /** People who left keep their history but get no new work. */
  active: boolean;
}

export interface Project {
  id: string;
  name: string;
  locality: string;
}

export interface Property {
  id: string;
  projectId: string | null;
  code: string;
  type: PropertyType;
  bhk: number | null;
  area: number;
  price: number;
  locality: string;
  facing: string;
  floor: number | null;
  /** Position along the floor, so a tower can be drawn as a stack. */
  line: number | null;
  status: PropertyStatus;
  listedAt: string;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  email: string;
  source: Source;
  agentId: string;
  stage: Stage;
  /** Furthest open stage ever reached, 0 (New) to 5 (Booked). Survives a loss, so funnels stay true. */
  furthest: number;
  budgetMin: number;
  budgetMax: number;
  type: PropertyType;
  bhk: number | null;
  localities: string[];
  timeline: Timeline;
  propertyId: string | null;
  dealValue: number | null;
  lostReason: LostReason | null;
  createdAt: string;
  stageAt: string;
  bookedAt: string | null;
}

export interface Visit {
  id: string;
  leadId: string;
  propertyId: string;
  agentId: string;
  at: string;
  status: VisitStatus;
  interest: number | null;
  feedback: string;
}

export interface FollowUp {
  id: string;
  leadId: string;
  agentId: string;
  dueAt: string;
  channel: Channel;
  note: string;
  doneAt: string | null;
}

/** One instalment of a booking's price. */
export interface Payment {
  id: string;
  leadId: string;
  label: string;
  amount: number;
  dueAt: string;
  paidAt: string | null;
  mode: PaymentMode | null;
  reference: string;
}

export interface Activity {
  id: string;
  leadId: string;
  kind: ActivityKind;
  text: string;
  at: string;
}

export interface Tables {
  agents: Agent;
  projects: Project;
  properties: Property;
  leads: Lead;
  visits: Visit;
  followUps: FollowUp;
  payments: Payment;
  activities: Activity;
}
export type TableName = keyof Tables;
export type Dataset = { [K in TableName]: Tables[K][] };

export interface Score {
  value: number;
  band: 'Hot' | 'Warm' | 'Cold';
  reasons: { points: number; label: string }[];
}
export type ScoredLead = Lead & { score: Score; lastContactAt: string | null };

export interface Match {
  propertyId: string;
  leadId: string;
  fit: number;
  notes: string[];
}

export interface Snapshot {
  agents: Agent[];
  projects: Project[];
  properties: Property[];
  leads: ScoredLead[];
  visits: Visit[];
  followUps: FollowUp[];
  payments: Payment[];
}

export interface Kpi {
  now: number;
  before: number;
}
export interface Analytics {
  days: number;
  /** Twelve equal slices of the period, oldest first. */
  trend: { leads: number; visits: number; bookings: number; value: number }[];
  kpis: { leads: Kpi; visits: Kpi; bookings: Kpi; value: Kpi };
  medianFirstContactHours: number | null;
  averageDaysToBook: number | null;
  funnel: { stage: Stage; count: number }[];
  /** `open` is what the open leads were worth at the end of the month, at top budget. */
  months: { month: string; value: number; bookings: number; leads: number; open: number }[];
  sources: { source: Source; leads: number; booked: number }[];
  agents: { agentId: string; leads: number; visits: number; bookings: number; value: number }[];
  lostReasons: { reason: LostReason; count: number }[];
  /** New leads by weekday (Monday first) and two-hour slot (midnight first). */
  arrivals: number[][];
  /** Open buyers who want each area, beside what is left to sell there. */
  demand: { locality: string; buyers: number; available: number }[];
  inventory: { status: PropertyStatus; count: number; value: number }[];
}

export interface Viewer {
  role: 'manager' | 'agent';
  agentId: string | null;
}
export interface Me extends Viewer {
  name: string;
}

/** What anyone may see without signing in. */
export interface Listing {
  name: string;
  locality: string;
  type: PropertyType;
  available: number;
  from: number;
  sizes: number[];
}
export interface ImportResult {
  added: number;
  skipped: { row: number; name: string; reason: string }[];
}
export interface Member {
  agentId: string | null;
  name: string;
  email: string;
  role: 'manager' | 'agent';
}
