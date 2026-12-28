import { z } from 'zod';
import {
  CHANNELS,
  LOST_REASONS,
  PAYMENT_MODES,
  PROPERTY_TYPES,
  SOURCES,
  STAGES,
  TIMELINES,
  PROPERTY_STATUSES,
} from './types.ts';

const text = (label: string, max = 120) =>
  z.string().trim().min(1, `${label} is needed.`).max(max, `${label} is too long.`);
const rupees = (label: string) =>
  z.number(`${label} is needed.`).int().positive(`${label} must be more than zero.`).max(1e12);
const bhk = z.number().int().min(1).max(10).nullable();
const instant = z.iso.datetime('Choose a date and time.');

const phone = z
  .string()
  .trim()
  .max(20)
  .regex(/^\+?[\d\s-]+$/, 'Use only digits in the phone number.')
  .refine((p) => p.replace(/\D/g, '').length >= 10, 'The phone number needs 10 digits.');
const email = z.union([z.literal(''), z.email('That email address looks wrong.')]);

export const leadInput = z
  .object({
    name: text('Name'),
    phone,
    email,
    source: z.enum(SOURCES),
    agentId: z.string(),
    budgetMin: z.number().int().min(0),
    budgetMax: rupees('Maximum budget'),
    type: z.enum(PROPERTY_TYPES),
    bhk,
    localities: z.array(z.string().max(60)).max(20),
    timeline: z.enum(TIMELINES),
  })
  .refine((l) => l.budgetMin <= l.budgetMax, 'The lowest budget is above the highest.');

export const moveInput = z.object({
  stage: z.enum(STAGES),
  propertyId: z.string().optional(),
  dealValue: rupees('Agreed price').optional(),
  lostReason: z.enum(LOST_REASONS).optional(),
});

export const propertyInput = z.object({
  code: text('Name or unit number', 60),
  type: z.enum(PROPERTY_TYPES),
  bhk,
  area: z.number('Area is needed.').int().positive('Area must be more than zero.'),
  price: rupees('Price'),
  locality: text('Area of the city', 60),
  facing: z.string().max(20),
  status: z.enum(PROPERTY_STATUSES),
});

export const visitInput = z.object({ leadId: z.string(), propertyId: z.string(), at: instant });
export const visitTime = z.object({ at: instant });
export const visitOutcome = z.object({
  status: z.enum(['Done', 'No-show', 'Cancelled']),
  interest: z.number().int().min(1).max(5).optional(),
  feedback: z.string().trim().max(500).default(''),
});

export const followUpInput = z.object({
  leadId: z.string(),
  dueAt: instant,
  channel: z.enum(CHANNELS),
  note: text('A note', 200),
});
export const contactInput = z.object({
  kind: z.enum([...CHANNELS, 'note']),
  text: text('A note', 500),
});
export const analyticsQuery = z.object({
  days: z.coerce.number().int().min(1).max(730).default(90),
  agentId: z.string().optional(),
});

export const paymentInput = z.object({
  mode: z.enum(PAYMENT_MODES),
  reference: z.string().trim().max(60).default(''),
});
export const importInput = z.object({
  agentId: z.string().optional(),
  rows: z
    .array(z.unknown())
    .min(1, 'The file has no rows.')
    .max(500, 'Import up to 500 rows at once.'),
});
export const enquiryInput = z.object({
  name: text('Your name'),
  phone,
  email,
  type: z.enum(PROPERTY_TYPES),
  bhk,
  budgetMax: rupees('Budget'),
  localities: z.array(z.string().max(60)).max(20),
  timeline: z.enum(TIMELINES),
  message: z.string().trim().max(500).default(''),
  /** Hidden from people. Only bots fill it in. */
  website: z.string().max(200).default(''),
});
export const agentInput = z.object({ name: text('Name', 80) });
export const handoverInput = z.object({ to: z.string() });

export type PaymentInput = z.infer<typeof paymentInput>;
export type EnquiryInput = z.infer<typeof enquiryInput>;
export type LeadInput = z.infer<typeof leadInput>;
export type MoveInput = z.infer<typeof moveInput>;
export type PropertyInput = z.infer<typeof propertyInput>;
export type VisitInput = z.infer<typeof visitInput>;
export type FollowUpInput = z.infer<typeof followUpInput>;
