-- Dial In analytics. Run once in the Supabase SQL editor.
-- Only call metadata is stored: no names, phone numbers, transcripts or recordings.
-- RLS is on with no policies, so only the server's secret key can read or write.

create table if not exists public.call_scorecards (
  call_id text primary key,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  channel text,                -- web | phone
  duration_s numeric,
  ended_reason text,
  resolved boolean,            -- setting changed and confirmed
  topic_id text,               -- Help Guide topic, e.g. 0405C_focus_mode
  camera_model text,
  mode text,                   -- photo | video | unknown
  steps_given int,
  lost_at_step int,            -- step where the caller got stuck, if any
  unanswered_question text,    -- what the manual couldn't answer: v2's backlog
  off_topic boolean,
  raw jsonb
);

create table if not exists public.tool_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  call_id text,
  query text,
  found boolean,
  top_topic_id text,
  score numeric,
  confidence numeric,
  alternates jsonb,
  latency_ms numeric
);

create index if not exists tool_events_call_id_idx on public.tool_events (call_id);

alter table public.call_scorecards enable row level security;
alter table public.tool_events enable row level security;

-- The PRD's scorecard in one row. security_invoker keeps RLS in force through the view.
create or replace view public.metrics with (security_invoker = true) as
select
  (select count(*) from public.call_scorecards) as calls,
  (select round(avg(case when resolved then 1 else 0 end)::numeric, 2)
     from public.call_scorecards where not coalesce(off_topic, false)) as resolution_rate,
  (select round(avg(case when lost_at_step is not null then 1 else 0 end)::numeric, 2)
     from public.call_scorecards) as lost_rate,
  (select percentile_cont(0.5) within group (order by duration_s)
     from public.call_scorecards where resolved) as median_resolved_duration_s,
  (select count(*) from public.tool_events) as searches,
  (select round(avg(case when found then 1 else 0 end)::numeric, 2) from public.tool_events) as search_hit_rate,
  (select percentile_cont(0.5) within group (order by latency_ms) from public.tool_events) as median_search_ms;

create or replace view public.unanswered_questions with (security_invoker = true) as
select created_at, call_id, unanswered_question
from public.call_scorecards
where unanswered_question is not null
order by created_at desc;
