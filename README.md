# LeadFlow AI

Multi-tenant SaaS CRM for AI-assisted client acquisition. Built with React, TypeScript, Vite, Tailwind CSS, TanStack Query, Recharts, dnd-kit, PapaParse, and Supabase (PostgreSQL + RLS + Edge Functions + OpenAI).

## 1. Environment Variables

Copy `.env.example` to `.env` and fill in your Supabase project values:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```

> **Security:** Never put `OPENAI_API_KEY` in `.env` or any `VITE_*` variable. All OpenAI calls run exclusively inside Supabase Edge Functions.

## 2. Database Setup & Migrations

Run the initial schema migration in your Supabase SQL Editor or via the Supabase CLI:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Migration file: `supabase/migrations/001_initial_schema.sql`

This provisions:
- All 18 lead statuses, channel/activity enums, and triggers (`updated_at`, auto-provisioning `profiles` & `business_profiles` on signup, `next_followup_at` sync)
- Strict Row Level Security (`user_id = auth.uid()`) on every table
- Trigram GIN indexes for fast debounced search and unique partial domain index

## 3. Deploy Edge Functions & Set Secrets

Set your OpenAI API key as a Supabase secret:

```bash
supabase secrets set OPENAI_API_KEY=sk-...
```

Deploy all 7 Edge Functions:

```bash
supabase functions deploy ai-extract-lead
supabase functions deploy ai-analyze-company
supabase functions deploy ai-generate-message
supabase functions deploy ai-rewrite-message
supabase functions deploy ai-analyze-reply
supabase functions deploy ai-generate-reply
supabase functions deploy ai-generate-followup
```

### Rotating Keys
- **OpenAI key:** Run `supabase secrets set OPENAI_API_KEY=sk-new-...` (no frontend redeploy required).
- **Supabase anon key:** Rotate in Supabase Dashboard → Settings → API, update `.env`, and rebuild the frontend.

## 4. Local Development & Tests

```bash
npm install
npm run dev
npm test
npm run build
```

## 5. Acceptance Test Checklist

1. Sign up as two users; verify User B cannot read or write User A's rows via UI or API.
2. Paste raw research in **AI Research**; verify extraction highlights evidence, flags missing fields, and saves nothing until confirmed.
3. Run **AI Analysis**; verify verified/assumption tags and weighted score sum (0–100).
4. Generate outreach across all 5 channels; remove pricing from Business Profile and confirm AI never invents prices.
5. Click **Mark as Sent**; verify counters, `last_contacted_at`, status, activity timeline, and follow-up schedule update.
6. Paste a client reply asking for pricing; verify reply analysis detects `pricing_request` and draft uses only saved info.
7. Paste a second reply; verify the new draft accounts for the full thread without repeating earlier content.
8. Generate 3 follow-ups on a silent lead; verify distinct angles/wording and that replied leads route to the reply assistant.
9. Drag a card across the **Pipeline** Kanban; verify status and timeline persist after refresh.
10. Import a CSV with duplicates via **All Leads → Import CSV**; verify duplicate report and CSV export.
11. Verify **Dashboard** metrics match database counts after each action.
12. Test on a `375px` mobile viewport and toggle Dark/Light themes in **Settings**.
