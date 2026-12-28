import { PROPERTY_TYPES, SOURCES, TIMELINES, type ScoredLead } from '../../shared/types.ts';

/** Reads CSV as spreadsheets write it: quoted cells may hold commas, quotes and new lines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some(Boolean)) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}

/** A cell that starts like a formula would run when opened in a spreadsheet, so it gets a quote. */
const cell = (value: unknown) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) && !/^\+?[\d\s-]+$/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
export const toCsv = (rows: unknown[][]) =>
  `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

const COLUMNS = {
  name: ['name', 'full name', 'buyer', 'customer', 'lead name'],
  phone: ['phone', 'mobile', 'phone number', 'mobile number', 'contact', 'contact number'],
  email: ['email', 'email address', 'e-mail'],
  source: ['source', 'lead source'],
  type: ['type', 'property type'],
  bhk: ['bhk', 'bedrooms', 'configuration'],
  budget: ['budget', 'budget (lakh)', 'max budget', 'highest budget', 'highest budget (lakh)'],
  areas: ['areas', 'area', 'location', 'locality', 'preferred areas', 'preferred location'],
  timeline: ['timeline', 'buying'],
};
type Column = keyof typeof COLUMNS;

const choose = <T extends string>(options: readonly T[], text: string, fallback: T) =>
  options.find((o) => o.toLowerCase() === text.toLowerCase()) ?? fallback;

/** "85", "85 lakh", "1.2 cr" or "8500000", in rupees. A bare small number means lakh. */
export function readBudget(text: string) {
  const n = Number(text.replace(/[^\d.]/g, ''));
  if (/cr/i.test(text)) return Math.round(n * 1e7);
  if (/l/i.test(text) || n < 100000) return Math.round(n * 1e5);
  return Math.round(n);
}

export function readLeads(text: string, places: string[]) {
  const [header = [], ...body] = parseCsv(text.replace(/^\uFEFF/, ''));
  const at = Object.fromEntries(
    Object.entries(COLUMNS).map(([key, names]) => [
      key,
      header.findIndex((h) => names.includes(h.toLowerCase())),
    ]),
  ) as Record<Column, number>;
  const missing = (['name', 'phone', 'budget'] as const).filter((k) => at[k] < 0);
  const rows = body.map((r) => {
    const get = (key: Column) => (at[key] < 0 ? '' : (r[at[key]] ?? ''));
    const type = choose(PROPERTY_TYPES, get('type'), 'Apartment');
    const bhk = parseInt(get('bhk'), 10);
    const wanted = get('areas').toLowerCase();
    return {
      name: get('name'),
      phone: get('phone'),
      email: get('email'),
      source: choose(SOURCES, get('source'), 'Website'),
      type,
      bhk: bhk > 0 && (type === 'Apartment' || type === 'Villa') ? bhk : null,
      budgetMin: 0,
      budgetMax: readBudget(get('budget')),
      localities: places.filter((p) => wanted.includes(p.toLowerCase())),
      timeline: choose(TIMELINES, get('timeline'), 'Within 3 months'),
    };
  });
  return { missing, rows };
}

export const leadsCsv = (leads: ScoredLead[], agentName: (id: string) => string) =>
  toCsv([
    [
      'Name',
      'Phone',
      'Email',
      'Source',
      'Stage',
      'Score',
      'Type',
      'BHK',
      'Highest budget (lakh)',
      'Areas',
      'Timeline',
      'Agent',
      'Added',
    ],
    ...leads.map((l) => [
      l.name,
      l.phone,
      l.email,
      l.source,
      l.stage,
      l.score.value,
      l.type,
      l.bhk,
      l.budgetMax / 1e5,
      l.localities.join(' / '),
      l.timeline,
      agentName(l.agentId),
      l.createdAt.slice(0, 10),
    ]),
  ]);
