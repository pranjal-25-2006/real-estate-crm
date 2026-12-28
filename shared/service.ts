import { computeAnalytics } from './analytics.ts';
import { isContact, matchLead, scoreLead } from './rules.ts';
import {
  leadInput,
  type EnquiryInput,
  type FollowUpInput,
  type LeadInput,
  type MoveInput,
  type PaymentInput,
  type PropertyInput,
  type VisitInput,
} from './schemas.ts';
import type { Store } from './store.ts';
import { atHour, DAY, HOUR, iso } from './time.ts';
import {
  STAGES,
  type Activity,
  type ActivityKind,
  type Agent,
  type Channel,
  type FollowUp,
  type ImportResult,
  type Lead,
  type Listing,
  type Match,
  type Payment,
  type Property,
  type ScoredLead,
  type Snapshot,
  type TableName,
  type Tables,
  type Viewer,
  type Visit,
} from './types.ts';

export class DomainError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
  ) {
    super(message);
  }
}

const VISIT_LENGTH = HOUR;
const SINGULAR: Record<TableName, string> = {
  agents: 'agent',
  projects: 'project',
  properties: 'property',
  leads: 'lead',
  visits: 'visit',
  followUps: 'follow-up',
  payments: 'payment',
  activities: 'activity',
};
/** Share of the price, and days after booking, for each instalment of the standard plan. */
const PAYMENT_PLAN: [label: string, share: number, days: number][] = [
  ['On booking', 0.1, 0],
  ['On agreement', 0.2, 30],
  ['Structure complete', 0.3, 120],
  ['Finishing complete', 0.3, 240],
  ['On possession', 0.1, 365],
];
const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);
const isOpen = (lead: Lead) => lead.stage !== 'Booked' && lead.stage !== 'Lost';

/** Every business rule lives here. The server and the browser demo both share it. */
export class CrmService {
  constructor(
    private store: Store,
    private now: () => number = Date.now,
    private viewer: Viewer = { role: 'manager', agentId: null },
  ) {}

  // ---- permissions: managers see the whole agency, agents see their own leads

  private mine(row: { agentId: string }) {
    return this.viewer.role === 'manager' || row.agentId === this.viewer.agentId;
  }

  private managerOnly(action: string) {
    if (this.viewer.role !== 'manager') throw new DomainError(403, `Only a manager can ${action}.`);
  }

  // ---- reading

  snapshot(): Snapshot {
    return {
      agents: this.store.all('agents'),
      projects: this.store.all('projects'),
      properties: this.store.all('properties'),
      leads: this.scored(),
      visits: this.store.all('visits').filter((v) => this.mine(v)),
      followUps: this.store.all('followUps').filter((f) => this.mine(f)),
      payments: this.store.all('payments').filter((p) => this.canSee('payments', p)),
    };
  }

  private scored(): ScoredLead[] {
    const available = this.store.all('properties').filter((p) => p.status === 'Available');
    const visits = Map.groupBy(this.store.all('visits'), (v) => v.leadId);
    const contact = new Map<string, string>();
    for (const a of this.store.all('activities'))
      if (isContact(a) && a.at > (contact.get(a.leadId) ?? '')) contact.set(a.leadId, a.at);
    const leads = this.store.all('leads').filter((l) => this.mine(l));
    return leads.map((lead) => {
      const last = contact.get(lead.id) ?? null;
      const stock = available.some((p) => matchLead(lead, p));
      return {
        ...lead,
        lastContactAt: last,
        score: scoreLead(lead, visits.get(lead.id) ?? [], last, stock, this.now()),
      };
    });
  }

  activities(leadId: string) {
    this.need('leads', leadId);
    return this.store
      .all('activities')
      .filter((a) => a.leadId === leadId)
      .sort((a, b) => b.at.localeCompare(a.at));
  }

  /** What the team has been doing lately, newest first. */
  recent(agentId: string | null): Activity[] {
    const leads = new Map(this.store.all('leads').map((l) => [l.id, l]));
    return this.store
      .all('activities')
      .filter((a) => {
        const lead = leads.get(a.leadId);
        return lead && this.mine(lead) && (!agentId || lead.agentId === agentId);
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 8);
  }

  matchesForLead(leadId: string): Match[] {
    const lead = this.need('leads', leadId);
    return this.rank(
      this.store
        .all('properties')
        .filter((p) => p.status === 'Available')
        .map((p) => matchLead(lead, p)),
    );
  }

  matchesForProperty(propertyId: string): Match[] {
    const property = this.need('properties', propertyId);
    return this.rank(
      this.store
        .all('leads')
        .filter((l) => isOpen(l) && this.mine(l))
        .map((l) => matchLead(l, property)),
    );
  }

  private rank(matches: (Match | null)[]) {
    return matches
      .filter((m) => m !== null)
      .sort((a, b) => b.fit - a.fit)
      .slice(0, 6);
  }

  analytics(days: number, agentId: string | null) {
    const scope = this.viewer.role === 'manager' ? agentId : this.viewer.agentId;
    return computeAnalytics(this.store, days, scope, this.now());
  }

  // ---- leads

  createLead(input: LeadInput): Lead {
    return this.store.transaction(() => {
      this.worker(input.agentId);
      if (!this.mine(input)) this.managerOnly('give a lead to someone else');
      this.rejectDuplicate(input.phone);
      const at = iso(this.now());
      const lead: Lead = {
        ...input,
        id: this.id('l'),
        stage: 'New',
        furthest: 0,
        propertyId: null,
        dealValue: null,
        lostReason: null,
        createdAt: at,
        stageAt: at,
        bookedAt: null,
      };
      this.store.put('leads', lead);
      this.log(lead.id, 'created', `Lead added from ${lead.source.toLowerCase()}`);
      this.addFollowUp(lead, this.now() + HOUR, 'Call', 'First call: confirm budget and timeline');
      return lead;
    });
  }

  /** Adds what it can and says why it left the rest, so one bad row does not waste the file. */
  importLeads(rows: unknown[], agentId?: string): ImportResult {
    return this.store.transaction(() => {
      if (agentId) this.worker(agentId);
      const result: ImportResult = { added: 0, skipped: [] };
      rows.forEach((row, i) => {
        const owner = this.viewer.agentId ?? agentId ?? this.leastBusy();
        const input = leadInput.safeParse({ ...(row as object), agentId: owner });
        const name = String((row as { name?: unknown } | null)?.name ?? '').slice(0, 60);
        const skip = (reason: string) => result.skipped.push({ row: i + 1, name, reason });
        if (!input.success) return skip(input.error.issues[0].message);
        try {
          this.createLead(input.data);
          result.added++;
        } catch (error) {
          if (!(error instanceof DomainError)) throw error;
          skip(error.message);
        }
      });
      return result;
    });
  }

  updateLead(id: string, input: LeadInput): Lead {
    return this.store.transaction(() => {
      const lead = this.need('leads', id);
      if (input.agentId !== lead.agentId) this.worker(input.agentId);
      if (input.agentId !== lead.agentId) this.managerOnly('reassign a lead');
      this.rejectDuplicate(input.phone, id);
      const next = { ...lead, ...input };
      this.store.put('leads', next);
      if (input.agentId !== lead.agentId) this.handOver(id, input.agentId);
      return next;
    });
  }

  /** A new owner takes over the open work too, or it would sit on the old agent's list. */
  private handOver(id: string, agentId: string) {
    for (const f of this.store.all('followUps'))
      if (f.leadId === id && !f.doneAt) this.store.put('followUps', { ...f, agentId: agentId });
    for (const v of this.store.all('visits'))
      if (v.leadId === id && v.status === 'Scheduled') {
        this.rejectClash(agentId, v.at, v.id);
        this.store.put('visits', { ...v, agentId: agentId });
      }
    this.log(id, 'note', `Reassigned to ${this.need('agents', agentId).name}`);
  }

  deleteLead(id: string) {
    this.managerOnly('delete a lead');
    this.store.transaction(() => {
      const lead = this.need('leads', id);
      if (lead.stage === 'Booked')
        throw new DomainError(409, 'Move this lead out of Booked before deleting it.');
      for (const table of ['visits', 'followUps', 'payments', 'activities'] as const)
        for (const row of this.store.all(table))
          if (row.leadId === id) this.store.remove(table, row.id);
      this.store.remove('leads', id);
    });
  }

  moveLead(id: string, input: MoveInput): Lead {
    return this.store.transaction(() => {
      const lead = this.need('leads', id);
      if (lead.stage === input.stage) return lead;
      const at = iso(this.now());
      const next: Lead = { ...lead, stage: input.stage, stageAt: at, lostReason: null };

      if (lead.stage === 'Booked') {
        const unit = this.need('properties', lead.propertyId!);
        if (unit.status === 'Sold')
          throw new DomainError(409, `${unit.code} is already sold, so this booking is final.`);
        const plan = this.store.all('payments').filter((p) => p.leadId === id);
        if (plan.some((p) => p.paidAt))
          throw new DomainError(
            409,
            'Money has been received for this booking. Undo those payments once refunded, then cancel.',
          );
        for (const p of plan) this.store.remove('payments', p.id);
        this.store.put('properties', { ...unit, status: 'Available' });
        Object.assign(next, { propertyId: null, dealValue: null, bookedAt: null, furthest: 4 });
      }

      let text = `Moved from ${lead.stage} to ${input.stage}`;
      if (input.stage === 'Booked') {
        if (!input.propertyId || !input.dealValue)
          throw new DomainError(400, 'Choose the unit and the agreed price to book this lead.');
        const unit = this.need('properties', input.propertyId);
        if (unit.status === 'Booked' || unit.status === 'Sold')
          throw new DomainError(409, `${unit.code} is already ${unit.status.toLowerCase()}.`);
        next.propertyId = unit.id;
        next.dealValue = input.dealValue;
        next.bookedAt = at;
        this.store.put('properties', { ...unit, status: 'Booked' });
        text = `Booked ${unit.code}`;
      }
      if (input.stage === 'Lost') {
        if (!input.lostReason) throw new DomainError(400, 'Choose why this lead was lost.');
        next.lostReason = input.lostReason;
        text = `Lost: ${input.lostReason.toLowerCase()}`;
      } else next.furthest = Math.max(next.furthest, STAGES.indexOf(input.stage));

      this.store.put('leads', next);
      this.log(id, 'stage', text);
      if (next.stage === 'Booked') this.planPayments(next);
      if (!isOpen(next)) this.closeOpenWork(id);
      return next;
    });
  }

  /** A closed lead must not keep appearing in anyone's day. */
  private closeOpenWork(leadId: string) {
    for (const f of this.store.all('followUps'))
      if (f.leadId === leadId && !f.doneAt) this.store.remove('followUps', f.id);
    for (const v of this.store.all('visits'))
      if (v.leadId === leadId && v.status === 'Scheduled')
        this.store.put('visits', { ...v, status: 'Cancelled', feedback: 'Lead closed' });
  }

  // ---- payments

  private planPayments(lead: Lead) {
    const start = Date.parse(lead.bookedAt!);
    let left = lead.dealValue!;
    PAYMENT_PLAN.forEach(([label, share, days], i) => {
      // The last instalment takes the rounding, so the plan always adds up to the price.
      const last = i === PAYMENT_PLAN.length - 1;
      const amount = last ? left : Math.round((lead.dealValue! * share) / 1000) * 1000;
      left -= amount;
      this.store.put('payments', {
        id: this.id('y'),
        leadId: lead.id,
        label,
        amount,
        dueAt: iso(start + days * DAY),
        paidAt: null,
        mode: null,
        reference: '',
      });
    });
  }

  /** Gives bookings made before payment plans existed a plan of their own. */
  addMissingPlans() {
    this.store.transaction(() => {
      const planned = new Set(this.store.all('payments').map((p) => p.leadId));
      for (const l of this.store.all('leads'))
        if (l.stage === 'Booked' && !planned.has(l.id)) this.planPayments(l);
    });
  }

  receivePayment(id: string, input: PaymentInput): Payment {
    return this.store.transaction(() => {
      const payment = this.need('payments', id);
      if (payment.paidAt) throw new DomainError(409, 'This payment is already recorded.');
      const next = { ...payment, ...input, paidAt: iso(this.now()) };
      this.store.put('payments', next);
      this.log(payment.leadId, 'payment', `Paid “${payment.label}” by ${input.mode.toLowerCase()}`);
      return next;
    });
  }

  undoPayment(id: string): Payment {
    this.managerOnly('undo a payment');
    return this.store.transaction(() => {
      const payment = this.need('payments', id);
      if (!payment.paidAt) throw new DomainError(409, 'This payment has not been received.');
      const next: Payment = { ...payment, paidAt: null, mode: null, reference: '' };
      this.store.put('payments', next);
      this.log(payment.leadId, 'payment', `Payment “${payment.label}” was undone`);
      return next;
    });
  }

  // ---- team

  addAgent(name: string): Agent {
    this.managerOnly('add an agent');
    return this.store.transaction(() => {
      const agent = { id: this.id('ag'), name, active: true };
      this.store.put('agents', agent);
      return agent;
    });
  }

  /** Stops new work for someone who is leaving, and hands their open leads to a colleague. */
  retireAgent(id: string, to: string): Agent {
    this.managerOnly('remove an agent');
    return this.store.transaction(() => {
      const agent = this.need('agents', id);
      if (id === to) throw new DomainError(400, 'Choose someone else to take over.');
      this.worker(to);
      for (const lead of this.store.all('leads'))
        if (lead.agentId === id && isOpen(lead)) {
          this.store.put('leads', { ...lead, agentId: to });
          this.handOver(lead.id, to);
        }
      const next = { ...agent, active: false };
      this.store.put('agents', next);
      return next;
    });
  }

  private worker(id: string): Agent {
    const agent = this.need('agents', id);
    if (!agent.active) throw new DomainError(409, `${agent.name} no longer takes leads.`);
    return agent;
  }

  /** New enquiries go to whoever has the fewest open leads. */
  private leastBusy(): string {
    const load = new Map(
      this.store
        .all('agents')
        .filter((a) => a.active)
        .map((a) => [a.id, 0]),
    );
    for (const l of this.store.all('leads'))
      if (isOpen(l) && load.has(l.agentId)) load.set(l.agentId, load.get(l.agentId)! + 1);
    const [first] = [...load].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
    if (!first) throw new DomainError(409, 'There is nobody to give this lead to.');
    return first[0];
  }

  // ---- the public website

  listings(): Listing[] {
    const projects = new Map(this.store.all('projects').map((p) => [p.id, p.name]));
    const groups = Map.groupBy(
      this.store.all('properties').filter((p) => p.status === 'Available'),
      // Single listings are named "Villa 4, Fernhill". The part after the comma is the place.
      (p) => projects.get(p.projectId ?? '') ?? p.code.split(', ').at(-1)!,
    );
    return [...groups].map(([name, units]) => ({
      name,
      locality: units[0].locality,
      type: units[0].type,
      available: units.length,
      from: Math.min(...units.map((u) => u.price)),
      sizes: [...new Set(units.flatMap((u) => u.bhk ?? []))].sort(),
    }));
  }

  /** Never says whether the number was already known: this is open to strangers. */
  enquire({ message, website, ...input }: EnquiryInput) {
    if (website) return;
    this.store.transaction(() => {
      const known = this.store.all('leads').find((l) => digits(l.phone) === digits(input.phone));
      const said = message ? `: “${message}”` : '';
      if (known) {
        this.log(known.id, 'note', `Enquired again on the website${said}`);
        if (isOpen(known))
          this.addFollowUp(known, this.now() + HOUR, 'Call', 'Call back: enquired again');
        return;
      }
      const lead = this.createLead({
        ...input,
        source: 'Website',
        budgetMin: 0,
        agentId: this.leastBusy(),
      });
      if (message) this.log(lead.id, 'note', `Wrote${said}`);
    });
  }

  logContact(id: string, kind: Channel | 'note', text: string) {
    return this.store.transaction(() => {
      const lead = this.need('leads', id);
      this.log(id, kind, text);
      if (kind !== 'note') this.advance(lead, 'Contacted');
    });
  }

  // ---- properties

  createProperty(input: PropertyInput): Property {
    this.managerOnly('add a property');
    return this.store.transaction(() => {
      this.rejectDuplicateCode(input.code);
      const property: Property = {
        ...input,
        id: this.id('p'),
        projectId: null,
        floor: null,
        line: null,
        listedAt: iso(this.now()),
      };
      this.store.put('properties', property);
      return property;
    });
  }

  updateProperty(id: string, input: PropertyInput): Property {
    this.managerOnly('change a property');
    return this.store.transaction(() => {
      const property = this.need('properties', id);
      this.rejectDuplicateCode(input.code, id);
      const holder = this.store.all('leads').find((l) => l.propertyId === id);
      if (holder && input.status !== 'Booked' && input.status !== 'Sold')
        throw new DomainError(
          409,
          `${property.code} is booked by ${holder.name}. Move that lead out of Booked to release it.`,
        );
      if (!holder && input.status === 'Booked')
        throw new DomainError(409, 'Book a unit by moving its buyer to Booked in the pipeline.');
      const next = { ...property, ...input };
      this.store.put('properties', next);
      return next;
    });
  }

  deleteProperty(id: string) {
    this.managerOnly('delete a property');
    this.store.transaction(() => {
      const property = this.need('properties', id);
      const used =
        this.store.all('leads').some((l) => l.propertyId === id) ||
        this.store.all('visits').some((v) => v.propertyId === id);
      if (used)
        throw new DomainError(409, `${property.code} has visits or a booking, so it must be kept.`);
      this.store.remove('properties', id);
    });
  }

  // ---- site visits

  scheduleVisit(input: VisitInput): Visit {
    return this.store.transaction(() => {
      const lead = this.need('leads', input.leadId);
      const property = this.need('properties', input.propertyId);
      if (!isOpen(lead))
        throw new DomainError(409, `${lead.name} is ${lead.stage.toLowerCase()}, so reopen first.`);
      if (property.status === 'Booked' || property.status === 'Sold')
        throw new DomainError(409, `${property.code} is already ${property.status.toLowerCase()}.`);
      if (Date.parse(input.at) < this.now())
        throw new DomainError(400, 'Choose a time in the future.');
      this.rejectClash(lead.agentId, input.at);
      const visit: Visit = {
        ...input,
        id: this.id('v'),
        agentId: lead.agentId,
        status: 'Scheduled',
        interest: null,
        feedback: '',
      };
      this.store.put('visits', visit);
      this.log(lead.id, 'stage', `Visit to ${property.code} scheduled`);
      this.advance(lead, 'Site visit');
      return visit;
    });
  }

  rescheduleVisit(id: string, at: string): Visit {
    return this.store.transaction(() => {
      const visit = this.scheduled(id);
      if (Date.parse(at) < this.now()) throw new DomainError(400, 'Choose a time in the future.');
      this.rejectClash(visit.agentId, at, id);
      const next = { ...visit, at };
      this.store.put('visits', next);
      this.log(visit.leadId, 'note', 'Visit moved to a new time');
      return next;
    });
  }

  closeVisit(
    id: string,
    outcome: { status: 'Done' | 'No-show' | 'Cancelled'; interest?: number; feedback: string },
  ): Visit {
    return this.store.transaction(() => {
      const visit = this.scheduled(id);
      const lead = this.need('leads', visit.leadId);
      const { code } = this.need('properties', visit.propertyId);
      if (outcome.status === 'Done' && !outcome.interest)
        throw new DomainError(400, 'Rate the buyer’s interest from 1 to 5.');
      if (outcome.status !== 'Cancelled' && Date.parse(visit.at) > this.now())
        throw new DomainError(409, 'This visit has not happened yet.');
      const next: Visit = {
        ...visit,
        status: outcome.status,
        feedback: outcome.feedback,
        interest: outcome.status === 'Done' ? outcome.interest! : null,
      };
      this.store.put('visits', next);

      const tomorrow = atHour(this.now(), 1, 11);
      if (outcome.status === 'Done') {
        const said = outcome.feedback ? `: “${outcome.feedback}”` : '';
        this.log(lead.id, 'visit', `Visited ${code}, interest ${outcome.interest} of 5${said}`);
        this.addFollowUp(lead, tomorrow, 'Call', `Ask what they thought of ${code}`);
      } else if (outcome.status === 'No-show') {
        this.log(lead.id, 'note', `Did not turn up to see ${code}`);
        this.addFollowUp(lead, tomorrow, 'WhatsApp', `Offer a new time to see ${code}`);
      } else this.log(lead.id, 'note', `Visit to ${code} cancelled`);
      return next;
    });
  }

  private scheduled(id: string): Visit {
    const visit = this.need('visits', id);
    if (visit.status !== 'Scheduled')
      throw new DomainError(409, 'This visit has already been closed.');
    return visit;
  }

  private rejectClash(agentId: string, at: string, except?: string) {
    const clash = this.store
      .all('visits')
      .find(
        (v) =>
          v.id !== except &&
          v.agentId === agentId &&
          v.status === 'Scheduled' &&
          Math.abs(Date.parse(v.at) - Date.parse(at)) < VISIT_LENGTH,
      );
    if (!clash) return;
    const agent = this.need('agents', agentId).name;
    const other = this.need('leads', clash.leadId).name;
    throw new DomainError(409, `${agent} is already showing a property to ${other} at that time.`);
  }

  // ---- follow-ups

  createFollowUp(input: FollowUpInput): FollowUp {
    return this.store.transaction(() => {
      const lead = this.need('leads', input.leadId);
      if (!isOpen(lead))
        throw new DomainError(409, `${lead.name} is ${lead.stage.toLowerCase()}, so reopen first.`);
      return this.addFollowUp(lead, Date.parse(input.dueAt), input.channel, input.note);
    });
  }

  completeFollowUp(id: string): FollowUp {
    return this.store.transaction(() => {
      const task = this.need('followUps', id);
      if (task.doneAt) throw new DomainError(409, 'This follow-up is already done.');
      const next = { ...task, doneAt: iso(this.now()) };
      this.store.put('followUps', next);
      this.log(task.leadId, task.channel, task.note);
      this.advance(this.need('leads', task.leadId), 'Contacted');
      return next;
    });
  }

  /** Moves a follow-up a day on from now, or from its due date if that is still ahead. */
  snoozeFollowUp(id: string): FollowUp {
    return this.store.transaction(() => {
      const task = this.need('followUps', id);
      if (task.doneAt) throw new DomainError(409, 'This follow-up is already done.');
      const due = Date.parse(task.dueAt);
      const next = {
        ...task,
        dueAt: iso(due > this.now() ? due + DAY : atHour(this.now(), 1, 11)),
      };
      this.store.put('followUps', next);
      return next;
    });
  }

  // ---- helpers

  private need<K extends TableName>(table: K, id: string): Tables[K] {
    const row = this.store.get(table, id);
    if (!row || !this.canSee(table, row))
      throw new DomainError(404, `That ${SINGULAR[table]} no longer exists.`);
    return row;
  }

  /** Another agent's records answer "not found", so their existence is not given away. */
  private canSee(table: TableName, row: Tables[TableName]) {
    if (table === 'leads') return this.mine(row as Lead);
    if (table === 'payments') {
      const lead = this.store.get('leads', (row as Payment).leadId);
      return !!lead && this.mine(lead);
    }
    if (table === 'visits' || table === 'followUps') return this.mine(row as Visit | FollowUp);
    return true;
  }

  private rejectDuplicate(phone: string, except?: string) {
    const twin = this.store
      .all('leads')
      .find((l) => l.id !== except && digits(l.phone) === digits(phone));
    if (!twin) return;
    if (this.mine(twin))
      throw new DomainError(409, `This number already belongs to ${twin.name} (${twin.stage}).`);
    const owner = this.need('agents', twin.agentId).name;
    throw new DomainError(409, `This number belongs to a lead that ${owner} is handling.`);
  }

  private rejectDuplicateCode(code: string, except?: string) {
    if (this.store.all('properties').some((p) => p.id !== except && p.code === code))
      throw new DomainError(409, `There is already a property called ${code}.`);
  }

  /** Real activity moves a lead forward, never back, and never reopens a closed one. */
  private advance(lead: Lead, stage: 'Contacted' | 'Site visit') {
    if (!isOpen(lead) || STAGES.indexOf(lead.stage) >= STAGES.indexOf(stage)) return;
    this.store.put('leads', {
      ...lead,
      stage,
      stageAt: iso(this.now()),
      furthest: Math.max(lead.furthest, STAGES.indexOf(stage)),
    });
    this.log(lead.id, 'stage', `Moved from ${lead.stage} to ${stage}`);
  }

  private addFollowUp(lead: Lead, due: number, channel: Channel, note: string): FollowUp {
    const row: FollowUp = {
      id: this.id('f'),
      leadId: lead.id,
      agentId: lead.agentId,
      dueAt: iso(due),
      channel,
      note,
      doneAt: null,
    };
    this.store.put('followUps', row);
    return row;
  }

  private log(leadId: string, kind: ActivityKind, text: string) {
    this.store.put('activities', { id: this.id('a'), leadId, kind, text, at: iso(this.now()) });
  }

  private id(prefix: string) {
    return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 14)}`;
  }
}
