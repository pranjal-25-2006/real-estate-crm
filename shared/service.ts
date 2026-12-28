import { computeAnalytics } from './analytics.ts';
import { isContact, matchLead, scoreLead } from './rules.ts';
import type { FollowUpInput, LeadInput, MoveInput, PropertyInput, VisitInput } from './schemas.ts';
import type { Store } from './store.ts';
import { atHour, DAY, HOUR, iso } from './time.ts';
import {
  STAGES,
  type ActivityKind,
  type Channel,
  type FollowUp,
  type Lead,
  type Match,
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
  activities: 'activity',
};
const digits = (phone: string) => phone.replace(/\D/g, '').slice(-10);
const isOpen = (lead: Lead) => lead.stage !== 'Booked' && lead.stage !== 'Lost';

/** Every business rule lives here. The API, the SQLite server and the browser demo all share it. */
export class CrmService {
  constructor(
    private store: Store,
    private now: () => number = Date.now,
    private viewer: Viewer = { role: 'manager', agentId: null },
  ) {}

  /** The same service, limited to what this person may see and do. */
  as(viewer: Viewer) {
    return new CrmService(this.store, this.now, viewer);
  }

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
      this.need('agents', input.agentId);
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

  updateLead(id: string, input: LeadInput): Lead {
    return this.store.transaction(() => {
      const lead = this.need('leads', id);
      this.need('agents', input.agentId);
      if (input.agentId !== lead.agentId) this.managerOnly('reassign a lead');
      this.rejectDuplicate(input.phone, id);
      const next = { ...lead, ...input };
      this.store.put('leads', next);
      if (input.agentId !== lead.agentId) {
        // A new owner takes over the open work too, or it would sit on the old agent's list.
        for (const f of this.store.all('followUps'))
          if (f.leadId === id && !f.doneAt)
            this.store.put('followUps', { ...f, agentId: input.agentId });
        for (const v of this.store.all('visits'))
          if (v.leadId === id && v.status === 'Scheduled') {
            this.rejectClash(input.agentId, v.at, v.id);
            this.store.put('visits', { ...v, agentId: input.agentId });
          }
        this.log(id, 'note', `Reassigned to ${this.need('agents', input.agentId).name}`);
      }
      return next;
    });
  }

  deleteLead(id: string) {
    this.managerOnly('delete a lead');
    this.store.transaction(() => {
      const lead = this.need('leads', id);
      if (lead.stage === 'Booked')
        throw new DomainError(409, 'Move this lead out of Booked before deleting it.');
      for (const table of ['visits', 'followUps', 'activities'] as const)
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
