import { DAY } from './time.ts';
import type {
  Activity,
  ActivityKind,
  Lead,
  Match,
  Property,
  Score,
  Source,
  Visit,
} from './types.ts';

const SOURCE_POINTS: Record<Source, number> = {
  Referral: 15,
  'Walk-in': 15,
  'Channel partner': 10,
  Website: 8,
  'Property portal': 5,
  'Instagram ad': 5,
};

export const CONTACT_KINDS = new Set<ActivityKind>(['Call', 'WhatsApp', 'Email', 'visit']);
export const isContact = (a: Activity) => CONTACT_KINDS.has(a.kind);

/** Buyers usually stretch a little, so a unit up to 5% over budget still counts. */
export const STRETCH = 1.05;

export function matchLead(lead: Lead, property: Property): Match | null {
  if (property.type !== lead.type) return null;
  if (property.price > lead.budgetMax * STRETCH) return null;
  if (lead.bhk && property.bhk && Math.abs(lead.bhk - property.bhk) > 1) return null;

  let fit = 40;
  const notes: string[] = [];
  if (property.price <= lead.budgetMax) {
    fit += 20;
    notes.push(property.price < lead.budgetMin ? 'below budget' : 'within budget');
  } else notes.push('slightly over budget');
  if (!lead.bhk || lead.bhk === property.bhk) {
    fit += 20;
    if (lead.bhk) notes.push(`${lead.bhk} BHK as asked`);
  } else notes.push(`${property.bhk} BHK, asked for ${lead.bhk}`);
  if (!lead.localities.length || lead.localities.includes(property.locality)) {
    fit += 20;
    if (lead.localities.length) notes.push('preferred area');
  } else notes.push('different area');
  return { leadId: lead.id, propertyId: property.id, fit, notes };
}

/**
 * A transparent points score. Every point has a reason the agent can read,
 * so a "Hot" label can always be explained.
 */
export function scoreLead(
  lead: Lead,
  visits: Visit[],
  lastContactAt: string | null,
  hasStock: boolean,
  now: number,
): Score {
  const reasons: Score['reasons'] = [];
  const add = (points: number, label: string) => reasons.push({ points, label });

  if (lead.timeline === 'Immediate') add(25, 'Wants to buy immediately');
  else if (lead.timeline === 'Within 3 months') add(15, 'Buying within 3 months');
  add(SOURCE_POINTS[lead.source], `Came from: ${lead.source.toLowerCase()}`);
  if (hasStock) add(15, 'We have available units that fit');
  else add(-10, 'Nothing available fits right now');

  const done = visits.filter((v) => v.status === 'Done');
  if (done.length) add(20, 'Has visited a site');
  const best = Math.max(0, ...done.map((v) => v.interest ?? 0));
  if (best >= 4) add(15, `Rated a visit ${best} out of 5`);
  if (visits.some((v) => v.status === 'Scheduled')) add(10, 'Visit scheduled');
  if (visits.some((v) => v.status === 'No-show')) add(-10, 'Missed a visit');

  const silent = (now - Date.parse(lastContactAt ?? lead.createdAt)) / DAY;
  if (lastContactAt && silent <= 7) add(10, 'In touch this week');
  else if (silent > 14) add(-15, `No contact for ${Math.floor(silent)} days`);

  const value = Math.max(
    0,
    Math.min(
      100,
      reasons.reduce((sum, r) => sum + r.points, 0),
    ),
  );
  return { value, band: value >= 65 ? 'Hot' : value >= 35 ? 'Warm' : 'Cold', reasons };
}
