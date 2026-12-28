-- Everything lives in its own schema, so Plotline can share a database with other apps.
CREATE SCHEMA IF NOT EXISTS plotline;

CREATE TABLE IF NOT EXISTS plotline.agents (
  id text PRIMARY KEY,
  name text NOT NULL
);

ALTER TABLE plotline.agents ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS plotline.projects (
  id text PRIMARY KEY,
  name text NOT NULL,
  locality text NOT NULL
);

CREATE TABLE IF NOT EXISTS plotline.properties (
  id text PRIMARY KEY,
  project_id text REFERENCES plotline.projects,
  code text NOT NULL UNIQUE,
  type text NOT NULL,
  bhk int,
  area int NOT NULL CHECK (area > 0),
  price bigint NOT NULL CHECK (price > 0),
  locality text NOT NULL,
  facing text NOT NULL,
  floor int,
  line int,
  status text NOT NULL CHECK (status IN ('Available', 'On hold', 'Booked', 'Sold')),
  listed_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS plotline.leads (
  id text PRIMARY KEY,
  name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  source text NOT NULL,
  agent_id text NOT NULL REFERENCES plotline.agents,
  stage text NOT NULL,
  furthest int NOT NULL,
  budget_min bigint NOT NULL,
  budget_max bigint NOT NULL CHECK (budget_max >= budget_min),
  type text NOT NULL,
  bhk int,
  localities text[] NOT NULL,
  timeline text NOT NULL,
  property_id text REFERENCES plotline.properties,
  deal_value bigint,
  lost_reason text,
  created_at timestamptz NOT NULL,
  stage_at timestamptz NOT NULL,
  booked_at timestamptz,
  CHECK ((stage = 'Booked') = (property_id IS NOT NULL)),
  CHECK ((stage = 'Lost') = (lost_reason IS NOT NULL))
);

-- The database itself refuses to sell one unit twice.
CREATE UNIQUE INDEX IF NOT EXISTS one_buyer_per_unit ON plotline.leads (property_id);

CREATE TABLE IF NOT EXISTS plotline.visits (
  id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES plotline.leads ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES plotline.properties,
  agent_id text NOT NULL REFERENCES plotline.agents,
  at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('Scheduled', 'Done', 'No-show', 'Cancelled')),
  interest int CHECK (interest BETWEEN 1 AND 5),
  feedback text NOT NULL
);

CREATE TABLE IF NOT EXISTS plotline.follow_ups (
  id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES plotline.leads ON DELETE CASCADE,
  agent_id text NOT NULL REFERENCES plotline.agents,
  due_at timestamptz NOT NULL,
  channel text NOT NULL,
  note text NOT NULL,
  done_at timestamptz
);

CREATE TABLE IF NOT EXISTS plotline.payments (
  id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES plotline.leads ON DELETE CASCADE,
  label text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  due_at timestamptz NOT NULL,
  paid_at timestamptz,
  mode text,
  reference text NOT NULL,
  CHECK ((paid_at IS NULL) = (mode IS NULL))
);

CREATE TABLE IF NOT EXISTS plotline.activities (
  id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES plotline.leads ON DELETE CASCADE,
  kind text NOT NULL,
  text text NOT NULL,
  at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS visits_by_lead ON plotline.visits (lead_id);
CREATE INDEX IF NOT EXISTS follow_ups_by_lead ON plotline.follow_ups (lead_id);
CREATE INDEX IF NOT EXISTS payments_by_lead ON plotline.payments (lead_id);
CREATE INDEX IF NOT EXISTS activities_by_time ON plotline.activities (at DESC);
CREATE INDEX IF NOT EXISTS activities_by_lead ON plotline.activities (lead_id, at);

CREATE TABLE IF NOT EXISTS plotline.users (
  email text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('manager', 'agent')),
  agent_id text REFERENCES plotline.agents,
  salt text NOT NULL,
  hash text NOT NULL,
  CHECK (role = 'manager' OR agent_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS plotline.sessions (
  token_hash text PRIMARY KEY,
  email text NOT NULL REFERENCES plotline.users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
