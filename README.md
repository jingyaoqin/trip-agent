# Trip Idea

A single-turn TypeScript agent with two real OpenRouter LLM stages and three
orchestrator-controlled tools backed by a sample catalog. Intent extraction produces constraints;
TypeScript searches destinations, batches quotes and calculates budgets, then
a second LLM ranks up to three options. The CLI returns a typed `suggestion`,
`clarification`, or safe `error`, with a readable summary and evaluation trace.

## Run

Requires Node.js 22+ and a configured OpenRouter account. Choose a model that
supports strict JSON-schema structured outputs. Native model tool calling is not required.

```sh
npm ci
cp -n .env.example .env
```

The CLI automatically loads the local `.env` file. Enter your OpenRouter key
in its `OPENROUTER_API_KEY` field using the editor; do not paste the key into
chat or commit it. `.env.example` is the shareable template, and `.env` files
are git-ignored. Existing shell variables take precedence. Programmatic callers
can pass configuration through `options.env` or use their process environment.

The configured starting model is `openrouter/free`, which routes among available
free models supporting the requested parameters. Both trip stages enforce zero
prompt/completion pricing, with no paid fallback. Free-tier capacity, rate limits,
model choice and structured-output reliability vary; successful responses within
twenty seconds are not guaranteed. Change `OPENROUTER_MODEL` in `.env` to select
a specific free model. Neither LLM receives tools.
Optional `OPENROUTER_RANKING_MODEL` overrides the ranking model; otherwise both
stages use `OPENROUTER_MODEL`. Requests use temperature 0 and max_tokens 2048
to bound output and provider credit reservation. Reasoning is explicitly disabled
for trip and judge requests so it cannot consume the JSON output budget. There are no retries.
Model details: https://openrouter.ai/openrouter/free

Once the key is configured:

```sh
npm run trip -- "Ideas for a warm December trip from JFK for four people"
```

The CLI accepts exactly one quoted request. Standard output contains one JSON
result; errors are also identified on standard error and exit with code 1.
CLI output omits trace logs by default. Set `TRIP_DEBUG=1` to include the
`trace` array in JSON and stream request-local events to standard error.
Agent API results and evaluation reports retain traces regardless of this flag.
Trace events include user text, so treat them as potentially sensitive.

```sh
npm test
npm run typecheck
npm run build
npm start -- "A Lisbon trip from JFK"
npm run eval -- multiple-limits eur-hotel no-coverage
```

Tests run offline: HTTP responses or the external model client are injected,
while the tools, schemas, deadline guard, and orchestration run normally.
The existing `runSmoke` SDK integration helper remains available for compatibility.

The discovery prompt uses XML-style sections, imperative instructions, and
complete typed examples for both extraction output variants. The root field
is `result`: `constraints` contains request facts and caveats; `clarification`
contains questions and caveats. The LLM returns no candidate/quote IDs or costs.
The orchestrator applies defaults, searches up to six destinations, and batches
flight/hotel lookups. Destination tags are scored before the six-city cap;
hotel selection prefers matching amenity tags after mandatory filters. Catalog
order breaks ties, and flights use the first returned quote. This is not an
optimal-price hotel policy. Ranking selects among those priced
candidates; the CLI returns ranked options with authoritative budgets and evidence.

Trace events include extracted and defaulted constraints, tool inputs/results,
candidate selection policy, evidence links for empty lookups, computed budgets,
ranking and final outcome. The evaluator captures this context directly.

## Costs In Results

Each `options[i].budget` contains `components` (flights, hotel, food/activities),
`total`, currency-separated `subtotals`, `comparisons`, `rooms`, `nights`, and
caveats. All amounts are integer minor units: `190000` USD means USD 1900.00.
Unknown costs/totals are `null`, never zero.

Flights multiply quote prices by party size; hotels multiply room rates by
nights and `ceil(party/capacity)` rooms. Food/activities use a disclosed allowance
of 20% of a compatible stated total budget, never a category cap. Each total,
per-person flight and nightly hotel limit is evaluated separately. Hard caps
and flexible warning thresholds remain distinct.

USD/EUR prices are estimates, with no conversion. Ambiguous "$" currencies stay
unresolved. Excluded flights are omitted from their scoped comparison;
already-booked flights are not charged again and unquoted onward transport
remains unknown. Ranking cannot change prices or promote a known hard-cap
overrun above available lower-tier candidates. An all-in estimate can remain
unknown even when a scoped hotel or flight comparison is known.

## Evaluation

Run all 25 fixtures (20 baseline, four preference scenarios and the Seattle weekend regression):

```sh
npm run eval
```

Append case IDs to select a subset. The ten added IDs are `multiple-limits`,
`eur-hotel`, `currency-mismatch`, `unsupported-origin`, `partial-party`,
`explicit-nights`, `excluded-destinations`, `warning-threshold`, `hard-overrun`,
and `no-coverage`. Unknown IDs print the available choices.
The four preference IDs are `romantic-city`, `boutique-stay`, `crowd-uncertainty`
and `repeat-visit`. `seattle-weekend` checks abbreviated months, inferred weekend
duration, a mixed adult/child party and unknown flight costs for a city origin.

The earlier assertion-only evaluator is preserved separately in
[eval/run-legacy.ts](eval/run-legacy.ts). It runs the original 20 fixtures and
checks without preference assertions or judge calls, using the current agent
and model configuration. It writes [eval-results/legacy-latest.json](eval-results/legacy-latest.json)
without overwriting the current evaluator's report.

```sh
npm run eval:legacy
npm run eval:legacy -- minimal multiple-limits
npm run eval -- --judge boutique-stay minimal
```

`--judge` opts into separate 0-5 **preference fit** and **explanation quality**
scores. `OPENROUTER_JUDGE_MODEL` defaults to `openrouter/free`; only that router
or a `:free` model is accepted, and routing enforces zero token prices. The report
records the actual routed judge model, rationale, issues, timing, coverage,
errors and skipped agent failures. Judge averages include scored cases only,
with failures reported separately. Judge errors exit nonzero; scores do not
replace objective assertions. The judge has a separate twenty-second deadline,
no tools and no retries. Free routing may select the same family as the trip model.

The two scored dimensions are **constraint adherence** and **grounding/budget
uncertainty**. Assertions independently check quote arithmetic, the allowance,
scope/exclusions, currencies, defaults, geography, ranks and summary consistency.
The current evaluator additionally checks preference claims and hotel names
against the selected evidence; the legacy evaluator keeps its original checks.
Errors score zero and stay in the aggregate denominator; any failed case makes
the command exit nonzero. The sanitized report is
[eval-results/latest.json](eval-results/latest.json), including input, result,
checks, trace, timing and aggregate scores. Each run replaces the latest report.
Reports contain request text; do not use sensitive travel inputs.

On 2026-12-06, five baseline live cases and all ten added cases passed both
dimensions across separate runs. This is a
small assertion-based check, not a statistical quality or latency guarantee.
After switching all LLM stages to free routing, an initial five-case P2/judge run completed
two agent cases with passing assertions, one judge score, one judge validation
error and three skipped judges following agent errors. The legacy `minimal`
live smoke passed separately. That run preceded disabling reasoning to prevent
free models from exhausting their output budget before returning JSON.
The Seattle weekend regression subsequently passed both assertion dimensions
with a scored free judge. This does not establish full free-model reliability.

Prompt engineering reference:
https://github.com/github/awesome-copilot/blob/main/agents/prompt-builder.agent.md

## Review Surface

- `src/agent/index.ts`: `suggestTrip(input, options)` full workflow; `discoverTrip` retains the unranked checkpoint API.
- `src/agent/orchestrator.ts`: fixed pipeline, defaults, quote batches, evidence grounding, safe results.
- `src/agent/budget.ts` and `src/agent/summary.ts`: scoped costs, ranking validation and authoritative summaries.
- `src/llm/client.ts`: OpenRouter SDK transport and strict response envelope.
- `src/prompts/discovery.ts` and `src/prompts/ranking.ts`: intent-only extraction and evidence-based ranking.
- `src/tools/` and `src/data/`: three tools, 14 cities, 28 routes and 27 hotels; searches are capped at six cities.
- `src/domain/contracts.ts`: TypeScript types and Zod runtime schemas.
- `tests/discovery.test.ts`: grounding, defaults, deadlines, limits, SDK protocol.
- `eval/cases.ts` and `eval/run.ts`: fixture assertions and live report runner.

All cities, climates, fares, and room rates are sample fixtures, not live travel
information. Unsupported routes yield no quotes; unknown costs remain unknown.
Missing duration defaults to seven days and missing party size to two travelers
unless partial party facts are present. Notes disclose defaults. The discovery
workflow makes at most two model calls and thirteen tool calls (one search plus
six flight/hotel pairs); clarification skips tools and ranking. Model calls default
to twenty seconds (fifteen is configurable through the API), with one shared
sixty-second request deadline and no retries. Final options expose `hotelName`
and `preferences.matched` / `preferences.unverified`. Unsupported crowd levels,
upscale quality and repeat-visit novelty stay unverified. Optional LLM judging
is available through the evaluator. No UI, real travel APIs,
authentication, sessions, database, deployment, or logging service is included.

See `docs/superpowers/plans/2026-12-06-trip-idea-low-level-design.md` for the reviewed
design and the remaining implementation stages.