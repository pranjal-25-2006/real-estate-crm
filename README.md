# Plotline

A CRM for a real estate sales team: inventory, leads, pipeline, site visits, follow-ups and analytics.
All the people, buildings and prices in it are made up.

![Three towers drawn as stacks of flats, coloured by status](docs/properties.png)

## What it does

- **Properties.** Each building is drawn as it stands, one cell for each flat, coloured by status. Filters dim what does not fit. Villas, plots and offices are listed below.
- **Leads.** Every buyer has a score out of 100 with the reason for each point, a list of available properties that fit, and a full history.
- **Pipeline.** Drag a card between stages, or use its menu. Booking asks for the unit and price; losing a lead asks why.
- **Site visits.** A week view. Recording an outcome plans the next call by itself.
- **Follow-ups.** Late, today, tomorrow and after, for each agent.
- **Analytics.** Funnel, sources, team results, reasons for losing leads, booked value by month and current stock.

![The pipeline board](docs/pipeline.png)

## Run it

Needs Node 22.13 or newer. The database is Node's built-in SQLite, so there is nothing else to install.

```sh
npm install
npm run build
npm start          # http://127.0.0.1:8787
```

The first start creates `data/plotline.db` with demo data and these accounts. The password for all of them is `plotline-demo`.

| Email                                      | Role                                               |
| ------------------------------------------ | -------------------------------------------------- |
| `manager@plotline.test`                    | Manager: sees everyone, edits inventory, reassigns |
| `aarohi@`, `kabir@`, `meher@`, `rohan@`... | Agent: sees and changes only their own leads       |

For development, `npm run dev` runs the API and the web app with live reload at http://localhost:5173. `npm run reset` erases the database and restores the demo data.

| Variable        | Default             | Purpose                                          |
| --------------- | ------------------- | ------------------------------------------------ |
| `PORT`, `HOST`  | `8787`, `127.0.0.1` | Where the server listens                         |
| `DB_PATH`       | `data/plotline.db`  | The SQLite file                                  |
| `DEMO_PASSWORD` | `plotline-demo`     | Password given to the demo accounts when created |
| `SECURE_COOKIE` | off                 | Set to `1` when serving over HTTPS               |

There is also a `Dockerfile`. Before putting it on the internet, set `DEMO_PASSWORD` and `SECURE_COOKIE`.

## How it is built

```
shared/   types, validation, business rules, API routes, demo data
server/   SQLite storage, sign-in and sessions, HTTP server
web/      React app
test/     rules and permissions, tested through the API
```

`shared/service.ts` holds every business rule and talks to a small `Store` interface. `server/sqlite.ts` implements it for real use, `MemoryStore` for the browser. The API is a [Hono](https://hono.dev) app, which takes a `Request` and returns a `Response`, so `npm run build:demo` can put the same API and rules inside a static page with no server. The rule tests run against both stores.

Rules worth reading the code for:

- A unit can have one buyer. The service checks it, and a unique index in SQLite enforces it.
- Cancelling a booking puts the unit back on sale. A sold unit is final.
- An agent cannot have two visits within the same hour.
- Closing a lead cancels its visits and follow-ups. Reassigning it hands them over.
- Duplicate phone numbers are refused, without telling an agent whose customer it is.
- Another agent's records answer "not found", not "forbidden".

Sign-in uses scrypt password hashes, HttpOnly SameSite cookies, session tokens stored only as digests, and a lockout after five failed attempts.

## Limits

- The lead score is a fixed points table, not machine learning.
- Lists are loaded whole and filtered in memory. That suits one agency with thousands of leads, not millions.
- It does not send messages. A follow-up records a call, WhatsApp or email that a person makes.
- There is no screen for managing accounts or resetting passwords.
- One time zone (India) and one currency (rupees).

## Tests

```sh
npm test
npm run typecheck
```
