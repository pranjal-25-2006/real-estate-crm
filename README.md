# Plotline

A CRM for a real estate sales team, from the first enquiry to the last instalment.
All the people, buildings and prices in it are made up.

**[Try it live](https://plotline-crm-nine.vercel.app)**: pick a person and walk in, no password. The data is wiped and made again each day.

![The dashboard, with a skyline whose lit windows are sold homes](docs/dashboard.png)

## What it does

- **Dashboard.** The skyline is the agency's own towers, and a window lights up when that home is booked. Below it: results against the period before, booked value and open pipeline by month, lead sources, the sales funnel, buyers against stock in each area, top agents, and good leads nobody has called this week.
- **Leads.** Every buyer has a score out of 100 with the reason for each point, a list of available properties that fit, and a full history. Import a CSV from a property portal or spreadsheet, or export what is on screen.
- **Pipeline.** Drag a card between stages, or use its menu. Booking asks for the unit and price; losing a lead asks why.
- **Site visits.** A week calendar. Recording an outcome plans the next call by itself.
- **Follow-ups.** Late, today, tomorrow and after, for each agent.
- **Messages.** Ready-written WhatsApp messages with the buyer's name, matching homes, visit time or amount due filled in. The agent checks the text and sends it from WhatsApp.
- **Properties.** Each building is drawn as it stands, one cell for each flat, coloured by status. There is also a gallery and a list.
- **Payments.** Each booking gets a five-part payment plan. The page shows what came in, what is late and what is due.
- **Analytics.** Funnel, sources, when leads arrive, reasons for losing them, team results and stock.
- **Team.** A manager adds agents, resets passwords, sees who is overloaded, and removes an agent by handing their work to a colleague.
- **Enquiry page.** A public page at `/#enquire` with live stock and a form. An enquiry becomes a lead with an agent and a first call due within the hour.

![Three towers drawn as stacks of flats, coloured by status](docs/properties.png)

![The pipeline board](docs/pipeline.png)

![Analytics](docs/analytics.png)

## Run it

Needs Node 22.13 or newer and a Postgres database. It is made for [Neon](https://neon.com), whose free plan is enough, but any Postgres works.

1. In Neon, create a project, press **Connect** and copy the pooled connection string.
2. Copy `.env.example` to `.env` and paste the string as `DATABASE_URL`.
3. Start the app:

```sh
npm install
npm run build
npm start          # http://127.0.0.1:8787
```

The first start creates the tables, adds demo data and makes these accounts. The password for all of them is `plotline-demo`.

| Email                                      | Role                                               |
| ------------------------------------------ | -------------------------------------------------- |
| `manager@plotline.test`                    | Manager: sees everyone, edits inventory, reassigns |
| `aarohi@`, `kabir@`, `meher@`, `rohan@`... | Agent: sees and changes only their own leads       |

For development, `npm run dev` runs the API and the web app with live reload at http://localhost:5173. `npm run reset -- --yes` erases all of Plotline's records and accounts and restores the demo data.

| Variable        | Default             | Purpose                                          |
| --------------- | ------------------- | ------------------------------------------------ |
| `DATABASE_URL`  | none, required      | Postgres connection string                       |
| `PORT`, `HOST`  | `8787`, `127.0.0.1` | Where the server listens                         |
| `DEMO_PASSWORD` | `plotline-demo`     | Password given to the demo accounts when created |
| `SECURE_COOKIE` | off                 | Set to `1` when serving over HTTPS               |

No AI key or other paid service is needed.

There is also a `Dockerfile`. Before putting it on the internet, set `DEMO_PASSWORD` and `SECURE_COOKIE`.

## How it is built

```
shared/   types, validation, business rules, API routes, demo data
server/   Postgres storage, sign-in and sessions, HTTP server
web/      React app
test/     rules and permissions, tested through the API
```

`shared/service.ts` holds every business rule as plain synchronous code. Each request is one unit of work: `server/postgres.ts` loads the records in a single query, the rules run on that working copy, and whatever changed is saved in one transaction. That keeps the number of trips to a distant database small and fixed. Writers take turns through a Postgres advisory lock, so two people cannot book the same unit at once.

The API is a [Hono](https://hono.dev) app, which takes a `Request` and returns a `Response`, so `npm run build:demo` can put the same API and rules inside a static page with no server. The tables live in their own `plotline` schema, so the database can be shared with other apps. The app fetches data when someone uses it, not on a timer, which lets an idle Neon database go to sleep.

Rules worth reading the code for:

- A unit can have one buyer. The service checks it, and a unique index in Postgres enforces it.
- Cancelling a booking puts the unit back on sale. A sold unit is final.
- A booking with money received cannot be cancelled until those payments are undone.
- An agent cannot have two visits within the same hour.
- Closing a lead cancels its visits and follow-ups. Reassigning it hands them over.
- Duplicate phone numbers are refused, without telling an agent whose customer it is.
- Another agent's records answer "not found", not "forbidden".

Sign-in uses scrypt password hashes, HttpOnly SameSite cookies, session tokens stored only as digests, and a lockout after five failed attempts. The public form takes at most 20 enquiries from one address in ten minutes and ignores bots that fill its hidden field.

## The public demo on Vercel

1. Import this repository at [vercel.com/new](https://vercel.com/new). `vercel.json` sets the build, so leave the settings as they are.
2. In the project, open Storage and create a new Neon database in Singapore. That adds `DATABASE_URL`.
3. Redeploy.

Visitors pick a person instead of signing in, and all share one agency. The first visit of each day (UTC) **wipes the database** and puts the demo back, so never point this build at a database you want to keep.

`npm run build:vercel` makes the build and [`server/vercel.ts`](server/vercel.ts) is the function. The normal server doesn't use either.

## Limits

- The lead score is a fixed points table, not machine learning.
- Each request loads the whole agency's records except the activity log, and changes are saved one at a time. That suits one agency with thousands of leads, not millions.
- Colleagues' changes appear when you change something or come back to the tab, not instantly.
- It does not send messages by itself. It writes a WhatsApp message and opens it, and a person presses send.
- It records payments but does not collect them. There is no payment gateway.
- Property pictures are drawings. There is no photo upload.
- Managers can reset an agent's password, but there is no reset by email.
- One time zone (India) and one currency (rupees).

## Tests

```sh
npm test
npm run typecheck
```

The tests run on [PGlite](https://pglite.dev), Postgres compiled to run inside Node, so they need no database. To use a real server, set `TEST_DATABASE_URL`. The tests erase its `plotline` schema, so never point it at real data, and run one test file at a time.
