import { matchLead } from './rules.ts';
import { atHour, DAY, HOUR, iso, startOfDay, weekdayOf } from './time.ts';
import {
  LOST_REASONS,
  STAGES,
  type ActivityKind,
  type Channel,
  type Dataset,
  type Lead,
  type Property,
  type PropertyType,
  type Source,
  type Timeline,
  type Visit,
} from './types.ts';

/**
 * Made-up demo data for a fictional agency. The random numbers are seeded, so every
 * install gets the same people, with dates placed relative to `now`.
 * Phone numbers start with 5, which no Indian mobile number does.
 */
export function createSeed(now: number): Dataset {
  let state = 20261228;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(xs: readonly T[]) => xs[int(0, xs.length - 1)];
  const weighted = <T>(xs: [T, number][]) => {
    let r = random() * xs.reduce((a, [, w]) => a + w, 0);
    for (const [x, w] of xs) if ((r -= w) < 0) return x;
    return xs[0][0];
  };
  let serial = 0;
  const id = (prefix: string) => `${prefix}_${String(++serial).padStart(5, '0')}`;

  const data: Dataset = {
    agents: ['Aarohi Kulkarni', 'Kabir Sethi', 'Meher Daruwala', 'Rohan Bhosale'].map(
      (name, i) => ({ id: `ag_${i + 1}`, name, active: true }),
    ),
    projects: [
      { id: 'pr_1', name: 'Neem Court', locality: 'Baner' },
      { id: 'pr_2', name: 'Kestrel Heights', locality: 'Kharadi' },
      { id: 'pr_3', name: 'Lakeside Terraces', locality: 'Hinjewadi' },
    ],
    properties: [],
    leads: [],
    visits: [],
    followUps: [],
    payments: [],
    activities: [],
  };

  // ---- inventory: three towers and a set of single listings
  const facings = ['East', 'West', 'North', 'South'];
  const towers = [
    { project: data.projects[0], prefix: 'NC', floors: 9, lines: [2, 3, 3, 2], rate: 11200 },
    { project: data.projects[1], prefix: 'KH', floors: 11, lines: [2, 2, 3, 4], rate: 10400 },
    { project: data.projects[2], prefix: 'LT', floors: 8, lines: [1, 2, 2, 3, 1], rate: 8100 },
  ];
  const areas: Record<number, number> = { 1: 640, 2: 980, 3: 1420, 4: 2050 };
  for (const t of towers)
    for (let floor = 1; floor <= t.floors; floor++)
      t.lines.forEach((bhk, i) => {
        const area = areas[bhk] + (i % 2) * 35;
        const price = Math.round((area * t.rate * (1 + floor * 0.008)) / 50000) * 50000;
        data.properties.push({
          id: id('p'),
          projectId: t.project.id,
          code: `${t.prefix}-${floor}0${i + 1}`,
          type: 'Apartment',
          bhk,
          area,
          price,
          locality: t.project.locality,
          facing: facings[i % 4],
          floor,
          line: i + 1,
          status: 'Available',
          listedAt: iso(now - int(370, 420) * DAY),
        });
      });
  const singles: [string, PropertyType, number | null, number, number, string][] = [
    ['Villa 4, Fernhill', 'Villa', 4, 3200, 48500000, 'Baner'],
    ['Villa 7, Fernhill', 'Villa', 4, 3350, 51000000, 'Baner'],
    ['Villa 2, Orchard Row', 'Villa', 3, 2600, 32500000, 'Wagholi'],
    ['Villa 5, Orchard Row', 'Villa', 3, 2600, 33000000, 'Wagholi'],
    ['Villa 9, Orchard Row', 'Villa', 4, 3000, 38500000, 'Wagholi'],
    ['Plot 11, Mahua Greens', 'Plot', null, 2400, 9600000, 'Wagholi'],
    ['Plot 14, Mahua Greens', 'Plot', null, 2750, 11000000, 'Wagholi'],
    ['Plot 21, Mahua Greens', 'Plot', null, 3100, 12400000, 'Wagholi'],
    ['Plot 27, Mahua Greens', 'Plot', null, 2400, 9900000, 'Wagholi'],
    ['Plot 32, Mahua Greens', 'Plot', null, 2900, 11700000, 'Wagholi'],
    ['Villa 12, Orchard Row', 'Villa', 3, 2700, 34000000, 'Wagholi'],
    ['Villa 14, Orchard Row', 'Villa', 4, 3100, 39500000, 'Wagholi'],
    ['Plot 12, Riverbend', 'Plot', null, 2300, 10200000, 'Hinjewadi'],
    ['Office 611, Signal House', 'Office', null, 1450, 20500000, 'Kharadi'],
    ['Office 702, Signal House', 'Office', null, 980, 14200000, 'Kharadi'],
    ['Plot 3, Riverbend', 'Plot', null, 1800, 8100000, 'Hinjewadi'],
    ['Plot 8, Riverbend', 'Plot', null, 2100, 9450000, 'Hinjewadi'],
    ['Office 302, Signal House', 'Office', null, 1150, 16500000, 'Kharadi'],
    ['Office 410, Signal House', 'Office', null, 1900, 27000000, 'Kharadi'],
    ['Office 508, Signal House', 'Office', null, 820, 12000000, 'Kharadi'],
  ];
  for (const [code, type, bhk, area, price, locality] of singles)
    data.properties.push({
      id: id('p'),
      projectId: null,
      code,
      type,
      bhk,
      area,
      price,
      locality,
      facing: pick(facings),
      floor: null,
      line: null,
      status: 'Available',
      listedAt: iso(now - int(20, 380) * DAY),
    });

  // ---- people
  const first =
    'Aditi Aman Ananya Arjun Bhavna Chirag Devika Dhruv Esha Farhan Gauri Harsh Ira Ishaan Jaya Karan Kavya Lakshya Madhav Mira Naina Nikhil Ojas Pallavi Parth Pooja Rahul Reema Ritvik Saanvi Sameer Shreya Siddharth Tanvi Tarun Uma Varun Vidya Yash Zoya'.split(
      ' ',
    );
  const last =
    'Agarwal Bansal Chavan Dalvi Fernandes Gokhale Iyer Jadhav Kale Khan Menon Nair Pandit Rao Shah Shinde Thomas Verma'.split(
      ' ',
    );
  const names = new Set<string>();
  const slots = new Set<string>();
  const log = (leadId: string, kind: ActivityKind, text: string, t: number) =>
    data.activities.push({ id: id('a'), leadId, kind, text, at: iso(t) });

  const visitAt = (agentId: string, t: number, days: number) => {
    for (let tries = 0; tries < 40; tries++) {
      const at = atHour(t, days, pick([10, 11, 12, 14, 15, 16, 17, 18]));
      const key = agentId + at;
      if (!slots.has(key)) return (slots.add(key), at);
    }
    return null;
  };
  const release = (agentId: string, at: number) => slots.delete(agentId + at);

  const praise = ['Liked the light in the living room', 'Happy with the layout', 'Family liked it'];
  const doubts = ['Found the kitchen small', 'Worried about traffic', 'Wants a higher floor'];
  const calls = [
    'Talked through budget and home loan',
    'Answered questions about possession date',
    'Shared price sheet and floor plan',
    'Discussed parking and maintenance charges',
  ];

  const TOTAL = 260;
  for (let n = 0; n < TOTAL; n++) {
    let name;
    do name = `${pick(first)} ${pick(last)}`;
    while (names.has(name));
    names.add(name);

    // The newest leads are the densest, and the last few arrived today.
    let created = now - random() * 0.8 * DAY;
    if (n >= 6) {
      let daysBack = Math.ceil(Math.pow(random(), 1.25) * 360);
      // People look for homes in the evening and at the weekend.
      const weekday = weekdayOf(atHour(now, -daysBack, 12));
      if (weekday < 4 && random() < 0.4) daysBack += weekday + 1 + int(0, 1);
      const hour = weighted([
        [8, 2],
        [9, 5],
        [10, 9],
        [11, 11],
        [12, 8],
        [13, 5],
        [14, 5],
        [15, 6],
        [16, 7],
        [17, 8],
        [18, 12],
        [19, 15],
        [20, 14],
        [21, 9],
      ]);
      created = atHour(now, -daysBack, hour) + int(0, 59) * 60_000;
    }
    const age = (now - created) / DAY;
    const agent = pick(data.agents).id;
    const source = weighted<Source>([
      ['Property portal', 30],
      ['Instagram ad', 26],
      ['Website', 14],
      ['Referral', 13],
      ['Walk-in', 9],
      ['Channel partner', 8],
    ]);
    const type = weighted<PropertyType>([
      ['Apartment', 82],
      ['Villa', 7],
      ['Plot', 6],
      ['Office', 5],
    ]);
    const want = pick(data.properties.filter((p) => p.type === type));
    const budgetMax = Math.round((want.price * (0.93 + random() * 0.25)) / 500000) * 500000;
    const lead: Lead = {
      id: id('l'),
      name,
      phone: `+91 5${String(5550000 + n * 37)
        .padStart(7, '0')
        .slice(0, 4)} ${String(10000 + n * 211).slice(-5)}`,
      email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
      source,
      agentId: agent,
      stage: 'New',
      furthest: 0,
      budgetMin: Math.round((budgetMax * 0.75) / 500000) * 500000,
      budgetMax,
      type,
      bhk: want.bhk,
      localities: random() < 0.75 ? [want.locality] : [],
      timeline: weighted<Timeline>([
        ['Immediate', 30],
        ['Within 3 months', 42],
        ['Later than 3 months', 28],
      ]),
      propertyId: null,
      dealValue: null,
      lostReason: null,
      createdAt: iso(created),
      stageAt: iso(created),
      bookedAt: null,
    };
    log(lead.id, 'created', `Lead added, source: ${source}`, created);

    // How far this lead got. Better sources go further, as they do in life.
    const quality = { Referral: 0.16, 'Walk-in': 0.13, 'Channel partner': 0.05 } as Partial<
      Record<Source, number>
    >;
    const lift = quality[source] ?? 0;
    let reach = 0;
    if (age > 0.4) reach = 1;
    for (const [stage, chance, minAge] of [
      [2, 0.68, 3],
      [3, 0.66, 6],
      [4, 0.5, 12],
      [5, 0.56, 20],
    ] as const)
      if (reach === stage - 1 && age > minAge && random() < chance + lift) reach = stage;

    let t = created;
    const step = (min: number, max: number) =>
      (t = Math.min(t + (min + random() * (max - min)) * DAY, now - HOUR));
    const moveTo = (stage: number) => {
      log(lead.id, 'stage', `Moved from ${lead.stage} to ${STAGES[stage]}`, t);
      lead.stage = STAGES[stage];
      lead.furthest = stage;
      lead.stageAt = iso(t);
    };
    const contact = (kind: Channel, text: string) => log(lead.id, kind, text, t);

    if (reach >= 1) {
      t = Math.min(created + (0.3 + Math.pow(random(), 2) * 9) * HOUR, now - 0.2 * HOUR);
      contact('Call', 'First call: confirmed budget and timeline');
      moveTo(1);
    }
    if (reach >= 2) {
      step(1, 3);
      contact(pick(['Call', 'WhatsApp'] as const), pick(calls));
      moveTo(2);
    }

    const stock = () =>
      data.properties
        .filter((p) => p.status === 'Available')
        .map((p) => ({ p, m: matchLead(lead, p) }))
        .filter((x) => x.m)
        .sort((a, b) => b.m!.fit - a.m!.fit)
        .slice(0, 8)
        .map((x) => x.p);
    let liked: Property | undefined;
    if (reach >= 3) {
      step(1, 3);
      const count = reach >= 4 ? int(1, 2) : 1;
      for (let i = 0; i < count; i++) {
        const options = stock();
        if (!options.length) break;
        const property = pick(options);
        const at = visitAt(agent, t, 1 + i);
        if (at === null || at > now - DAY) {
          if (at !== null) release(agent, at);
          break;
        }
        const missed = reach === 3 && random() < 0.22;
        const interest = reach >= 4 ? int(4, 5) : int(2, 4);
        const feedback = interest >= 4 ? pick(praise) : pick(doubts);
        const visit: Visit = {
          id: id('v'),
          leadId: lead.id,
          propertyId: property.id,
          agentId: agent,
          at: iso(at),
          status: missed ? 'No-show' : 'Done',
          interest: missed ? null : interest,
          feedback: missed ? '' : feedback,
        };
        data.visits.push(visit);
        if (missed) log(lead.id, 'note', `Did not turn up to see ${property.code}`, at + HOUR);
        else {
          liked = property;
          log(
            lead.id,
            'visit',
            `Visited ${property.code}, interest ${interest} of 5: “${feedback}”`,
            at + HOUR,
          );
        }
        if (lead.furthest < 3) moveTo(3);
        t = at + 2 * HOUR;
      }
      if (lead.furthest < 3) reach = 2;
    }
    if (reach >= 4 && liked) {
      step(1, 5);
      contact('Call', 'Discussed price and payment plan');
      moveTo(4);
    }
    if (reach >= 5 && liked && liked.status === 'Available') {
      step(3, 16);
      const listed = liked.price;
      lead.stage = 'Booked';
      lead.furthest = 5;
      lead.stageAt = lead.bookedAt = iso(t);
      lead.propertyId = liked.id;
      lead.dealValue = Math.round((listed * (0.955 + random() * 0.045)) / 10000) * 10000;
      liked.status = now - t > 75 * DAY ? 'Sold' : 'Booked';
      log(lead.id, 'stage', `Booked ${liked.code}`, t);
    } else if (
      reach >= 1 &&
      age > 24 &&
      random() < Math.min(0.96, (reach >= 4 ? 0 : 0.2) + age / 150)
    ) {
      step(4, 20);
      lead.stage = 'Lost';
      lead.stageAt = iso(t);
      lead.lostReason = weighted(
        LOST_REASONS.map((r, i) => [r, [24, 20, 13, 8, 26, 9][i]] as [typeof r, number]),
      );
      log(lead.id, 'stage', `Lost: ${lead.lostReason.toLowerCase()}`, t);
    }
    data.leads.push(lead);
  }

  // ---- instalments: nearly everything due has been paid, a few are late
  const plan: [string, number, number][] = [
    ['On booking', 0.1, 0],
    ['On agreement', 0.2, 30],
    ['Structure complete', 0.3, 120],
    ['Finishing complete', 0.3, 240],
    ['On possession', 0.1, 365],
  ];
  for (const lead of data.leads) {
    if (!lead.bookedAt) continue;
    let left = lead.dealValue!;
    let behind = false;
    plan.forEach(([label, share, days], i) => {
      const amount =
        i === plan.length - 1 ? left : Math.round((lead.dealValue! * share) / 1000) * 1000;
      left -= amount;
      const due = Date.parse(lead.bookedAt!) + days * DAY;
      const paid = due + (i ? int(-6, 9) : 0) * DAY;
      // Only a recent instalment can be late, since older ones have long been chased.
      const slow = i > 0 && now - due < 80 * DAY && random() < 0.35;
      if (paid > now || slow) behind = true;
      data.payments.push({
        id: id('y'),
        leadId: lead.id,
        label,
        amount,
        dueAt: iso(due),
        paidAt: behind ? null : iso(paid),
        mode: behind
          ? null
          : i
            ? pick(['Bank transfer', 'Home loan', 'Home loan'] as const)
            : pick(['Cheque', 'UPI', 'Bank transfer'] as const),
        reference: '',
      });
      if (!behind) log(lead.id, 'payment', `Paid “${label}”`, paid);
    });
  }

  // ---- a few units on hold, so the stack shows every state
  for (const p of data.properties)
    if (p.status === 'Available' && random() < 0.06) p.status = 'On hold';

  // ---- today's work: recent contact, visits ahead and a call list
  const open = data.leads.filter((l) => l.stage !== 'Booked' && l.stage !== 'Lost');
  open.forEach((lead, i) => {
    const last = Date.parse(lead.stageAt);
    if (lead.stage !== 'New' && now - last > 9 * DAY && random() < 0.72)
      log(
        lead.id,
        pick(['Call', 'WhatsApp'] as const),
        pick(calls),
        atHour(now, -int(1, 8), int(10, 17)),
      );

    if ((lead.stage === 'Qualified' || lead.stage === 'Site visit') && random() < 0.6) {
      const options = data.properties.filter((p) => p.status === 'Available' && matchLead(lead, p));
      const at = options.length ? visitAt(lead.agentId, now, i % 3 === 0 ? 0 : int(1, 6)) : null;
      if (at !== null) {
        const property = pick(options);
        data.visits.push({
          id: id('v'),
          leadId: lead.id,
          propertyId: property.id,
          agentId: lead.agentId,
          at: iso(at),
          status: 'Scheduled',
          interest: null,
          feedback: '',
        });
        if (lead.stage === 'Qualified') {
          const when = now - int(2, 20) * HOUR;
          log(lead.id, 'stage', `Visit to ${property.code} scheduled`, when);
          log(lead.id, 'stage', 'Moved from Qualified to Site visit', when);
          Object.assign(lead, { stage: 'Site visit', furthest: 3, stageAt: iso(when) });
        }
      }
    }

    const notes: Partial<Record<Lead['stage'], [Channel, string][]>> = {
      New: [['Call', 'First call: confirm budget and timeline']],
      Contacted: [
        ['WhatsApp', 'Send three options that fit the budget'],
        ['Call', 'Ask about loan approval'],
      ],
      Qualified: [['Call', 'Offer two times for a site visit']],
      'Site visit': [
        ['WhatsApp', 'Share location and parking details'],
        ['Call', 'Ask what they thought of the visit'],
      ],
      Negotiation: [
        ['Call', 'Reply on the discount they asked for'],
        ['Email', 'Send the payment schedule'],
      ],
    };
    const [channel, note] = pick(notes[lead.stage]!);
    const offset =
      lead.stage === 'New'
        ? 0
        : weighted([
            [-2, 8],
            [-1, 11],
            [0, 26],
            [1, 24],
            [2, 17],
            [4, 14],
          ]);
    data.followUps.push({
      id: id('f'),
      leadId: lead.id,
      agentId: lead.agentId,
      dueAt: iso(atHour(now, offset, int(10, 18))),
      channel,
      note,
      doneAt: null,
    });

    // Work already ticked off, some of it today.
    if (lead.stage !== 'New' && random() < 0.7) {
      const midnight = startOfDay(now);
      const back = random() < 0.35 ? 0 : int(1, 6);
      const done = back
        ? atHour(now, -back, int(10, 18))
        : midnight + (0.4 + random() * 0.6) * (now - midnight);
      const [by, what] = pick(notes[lead.stage]!);
      data.followUps.push({
        id: id('f'),
        leadId: lead.id,
        agentId: lead.agentId,
        dueAt: iso(done),
        channel: by,
        note: what,
        doneAt: iso(done),
      });
    }
  });

  return data;
}
