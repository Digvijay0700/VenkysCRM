# Marketing CRM (Bala Industries)

React + TypeScript + Vite, Supabase (database and auth).

## Run it
    npm install
    cp .env.example .env      # then fill in the Supabase URL and publishable key
    npm run dev               # http://localhost:5173
    npm run build             # must pass before opening a PR

## Where things go
    src/pages/        one folder or file per module (Customers, Leads, ...)
    src/components/   shared pieces (Layout, tables, forms)
    src/lib/          supabase client and helpers
    src/modules.ts    sidebar and routes: add a line to add a module
    supabase/         SQL migrations, numbered: 001_profiles.sql, 002_customers.sql ...

## Team workflow
1. `git checkout main && git pull`
2. `git checkout -b feature/CRM-003-login`  (task code from the tracker)
3. Commit often, messages start with the task code: `CRM-003: add login form`
4. `git push -u origin HEAD`, open a pull request into `main`
5. Digvijay reviews and merges. Nobody pushes directly to `main`.
6. Pull `main` again before starting the next task.

Rules: never commit `.env` or a secret key; database changes go in `supabase/` as a new numbered file, never by editing an old one.
