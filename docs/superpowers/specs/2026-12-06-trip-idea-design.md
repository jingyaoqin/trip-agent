# Trip Idea High-Level Design

**Status**: Full workflow and authorized P2 preferences/optional judge implemented on 2026-12-06. All model stages use free routing; latest live P2 run has partial failures. Original 20-case assertion-only evaluation is retained separately.  
**Requirements**: ../../spec.md

## Intent And Scope

Demonstrate a real single-turn, orchestrator-controlled travel agent using TypeScript and
OpenRouter, with mock travel data and honest structured suggestions. Finish
the implementation, offline tests, live evaluation, and setup documentation
within two hours. Budget correctness, useful defaults, geographic constraints,
and grounded warmth inference take priority over detailed preference matching.

No UI, database, real travel APIs, sessions, retries, deployment, or multi-agent
framework. P2 preference refinements and LLM judging can be omitted. Returning
only questions for every incomplete request, inventing live prices, or claiming
affordability with unknown costs would defeat the purpose.

## Approaches

1. **Orchestrator-controlled pipeline with three tools (selected).**
  The first LLM extracts constraints. TypeScript searches destinations,
  batches flight/hotel queries, validates evidence and calculates budgets;
  a second LLM ranks the resulting candidates. Fixed execution and structured
  trace context make evaluation independent of model-selected function calls.
2. **Four tools including a budget checker (not selected).** Makes budget
   comparisons visible as model tool calls, but adds an unnecessary contract
   when the calculation is only flights, hotels, and a simple allowance.
3. **Model-controlled three-tool loop (superseded).** The previous design
  let Discovery choose tool calls and quote IDs. It was replaced so evidence
  gathering and pipeline progression do not depend on the model choosing to call tools.

The user selected orchestrator-owned tool execution and arithmetic. Food and
activities use an explicitly disclosed allowance of 20% of a stated total
budget. This is not 20% of flight-plus-hotel costs.

## Components And Flow

Use one entry function, `suggestTrip(request)`, and a thin CLI printing JSON.
Keep four small responsibilities: schemas, mock tools/catalog, agent
orchestration with budget calculation, and tests/evaluation. Two sequential
LLM stages run inside the same orchestrator, not a multi-agent framework.

Organize source into `agent/` for orchestration/business rules, `tools/` with
one implementation per travel tool and a fixed registry, `data/` for mock
records, `prompts/` for the two stage templates, `llm/` for the provider adapter,
and `domain/` for shared contracts. The CLI remains thin. The low-level design
defines exact paths and migration of the current integration spike.

```mermaid
flowchart TD
    CLI[CLI / suggestTrip entry] --> ORCH[Trip Orchestrator: shared 60-second deadline]
    ORCH --> DISC[LLM Stage 1: Constraint Extraction via OpenRouter]
    DISC -->|typed constraints only| NORMAL[Orchestrator: validate and apply defaults]
    NORMAL --> DEST[Destination Search Tool: up to six cities]
    DEST --> BATCH[Orchestrator: batch quote requests]
    BATCH --> FLIGHT[Flight Estimate Tool]
    BATCH --> HOTEL[Accommodation Search Tool]
    DEST -.-> DATA[In-memory Mock Catalog]
    FLIGHT -.-> DATA
    HOTEL -.-> DATA
    FLIGHT --> VALID[Orchestrator: assemble candidates and validate evidence]
    HOTEL --> VALID
    VALID --> BUDGET[Budget Calculator: flights + hotel + 20 percent allowance]
    BUDGET --> RANK[LLM Stage 2: Rank Candidates via OpenRouter]
    RANK -->|top 3 IDs and rationales| FINAL[Final Validator and Summary Builder]
    FINAL --> RESULT[Structured ranked options + human-readable summary]
    DISC -->|insufficient context| CLARIFY[Structured clarification + summary]
    ORCH -.-> TRACE[Trace Collector: stage events and tool evidence]
    NORMAL -.-> TRACE
    BATCH -.-> TRACE
    VALID -.-> TRACE
    BUDGET -.-> TRACE
    FINAL -.-> TRACE
    TRACE --> EVAL[Eval Harness: assertions and summary report]
    ORCH -->|timeout or operational failure| ERROR[Structured error + summary]
```

**OpenRouter is the provider, not the model name.** Stage 1 is the constraint
extraction LLM; Stage 2 is the ranking LLM. They are separate invocations with
different prompts and may use the same underlying model. Stage 2 is part of
the P1 travel workflow, not the deferred P2 evaluation judge.

Stage 1 interprets natural language and infers preferences. In one structured
response it returns typed constraints with provenance and caveats, or useful
clarification questions. Missing quantities remain unknown for the orchestrator
to default. No travel tools are sent to the model; it never returns candidate,
quote or property IDs, prices, or a priced itinerary.

The orchestrator validates extraction, applies disclosed defaults, calls
destination search once, and receives up to six supported cities. It batches
flight/hotel lookups for those cities, skipping flights when origin is unknown
or flights are already booked. Candidate order follows destination catalog
order; the first returned flight/property is selected for each city. This is
a disclosed deterministic policy, not optimal lodging or preference ranking.
Applicable same-currency hard nightly caps filter hotels; warning thresholds,
total/per-person caps and unresolved currencies never become nightly filters.
The orchestrator validates selected IDs against actual tool results and later
computes budgets. Missing quotes remain null, with tool coverage caveats and
attempted call IDs retained even when results are empty.

Stage 2 receives the original request, normalized constraints, validated
candidates, tool evidence, and calculated budget comparisons. Tools are
disabled for this stage. It returns up to three unique candidate IDs in ranked
order with a rationale and tradeoffs for each. It cannot add new destinations
or change computed costs. Prefer essential-constraint matches and known budget
fit over unknown affordability or known budget overruns; keep those statuses
explicit. Detailed preference ranking remains P2. If no option satisfies a
hard budget, explain the mismatch rather than label an over-budget fallback
as a fit. The orchestrator checks the ranked subset, attaches authoritative
costs, assigns ranks 1 through N, and builds the final summary.

Return fewer candidates/options when coverage is limited. An explicit Tokyo
request can return one Tokyo option; do not replace it merely to fill slots.
Clarification-only requests skip ranking. Invalid or duplicate selected IDs
return a validation error rather than silently changing the ranking.

Proposed implementation choices, not previous user decisions: Node.js 22+,
the OpenAI SDK configured for OpenRouter, Zod validation, and Vitest tests.
Configure `OPENROUTER_API_KEY` and `OPENROUTER_MODEL`; select a model supporting
strict structured output. Neither stage requires native tool calling. Both stages use this model by default;
an optional `OPENROUTER_RANKING_MODEL` can override Stage 2. Do not hardcode
a model family now.

## Three Tools

| Tool | Inputs | Output and responsibility |
| --- | --- | --- |
| `search_destinations` | Optional destination/region, exclusions, month/season, warmth preference; optional preference tags for P2 ranking | Up to six matching catalog cities with IDs, region, tags, and seasonal climate evidence; explicit no coverage when unsupported. |
| `estimate_flights` | Origin city or airport, destination ID, party size, month/season if known | Quote IDs, route scope, mock price per traveler, currency, and caveats; unknown route stays unknown. |
| `search_accommodations` | Destination ID, party size, optional month/season, nightly cap and currency, essential amenities | Property IDs, nightly room rate, capacity, currency, amenities, and coverage caveats; no invented properties. |

Tools validate arguments and only read the in-memory catalog. Prices are mock
reference estimates, not availability. Return evidence IDs so selected costs
and climate claims can be checked against the tool results. Geographic and
warmth filtering happen in destination search, not only in final prose.
Cross-currency hotel caps cannot filter an otherwise unrelated currency quote
as affordable; return it with unknown comparability or report no coverage.

Keep the catalog small but include at least six distinct cities supporting
one broad discovery demonstration; no need for six matches to every request.
Include European
cities, a December-warm destination, and Tokyo, with enough supported routes
and properties for a useful live three-tool demonstration. Use month-specific
warmth tags; do not treat a city as warm year-round. The exact catalog is left
to the builder. Unsupported requests can produce partial suggestions.

## City Metadata And Preference Tags

Use one shared city metadata shape: `id`, `name`, `country`, `region`, `tags`,
and `climateByMonth`. Geography and seasonal climate are structured facts for
P1 filtering; generic tags support P2 preference ranking. Hotel amenities,
capacity, and prices stay on accommodation records, not city records.

Use a small fixed vocabulary rather than arbitrary model-generated tags:

- Activities/interests: `beach`, `historic_sites`, `museums`, `hiking`,
  `nightlife`, `food`, `architecture`, `nature`.
- Atmosphere: `romantic`, `quiet`, `lively`, `family_friendly`.
- Convenience: `walkable`, `public_transit`.

The model maps request language to supported tags, preserving whether a
preference was explicit or inferred. For example, "I love old buildings" can
map to `historic_sites` and `architecture`. When P2 ranking is implemented,
prefer matching tags only after hard geographic and essential filters; tag
matches must not outweigh a required region or seasonal warmth constraint.
The catalog need not populate every tag for every city.

`climateByMonth` contains mock warmth categories (such as `cold`, `mild`, or
`warm`) with their mock source; monthly temperatures are optional. Do not
use a permanent city-level `warm` tag to satisfy a seasonal request. Missing
metadata means not verified, not proven unavailable. Subjective atmosphere
tags are approximate and must not support categorical claims about crowd
levels or romantic appeal. Detailed tag ranking remains P2; geography and
grounded seasonal warmth remain P1.

## Defaults And Interpretation

- Unspecified duration: seven days; unspecified party size: two travelers.
  Disclose defaults and never overwrite explicit or partially supplied facts.
- Proposed lodging convention: days minus one night, minimum one night;
  seven days means six nights. "Long weekend" means three days/two nights,
  disclosed as an interpretation. Explicit night counts override this rule.
- Exact dates remain unknown when only a month/season is supplied. Unknown
  season prevents verified season-specific climate matching, not all ideas.
- Infer warmth from escaping cold; retain December and New York origin-city
  context, but never infer JFK specifically. Explicit preferences win.
- Do not invent budget or currency. Ambiguous dollar symbols remain flagged
  unless context supports an explicitly labeled currency inference.
- "Cheap" alone returns clarification questions about origin, interests or
  destination, and budget. Defaults are not enough to make it a usable request.
- Missing origin prevents a flight quote, not a destination/hotel suggestion;
  missing budget prevents confirmed affordability, not all suggestions.

## Orchestrator Budget Calculation

Use integer minor currency units for arithmetic. Validate positive quantities
and derive prices only from selected mock quotes/properties.

- Flights: per-traveler quote times party size. Preserve one-way/return route
  scope. The existing flight to Lisbon is excluded, not an unknown new cost;
  onward travel remains separate and may be unknown.
- Accommodation: nightly room rate times nights times required rooms. Derive
  rooms from party size and the property's stated capacity and disclose the
  allocation. Mock fares do not model child discounts; flag this for families.
- Food and activities: 20% of the applicable stated total budget, rounded to
  the nearest minor unit. Label it a budget allowance, not a tool price.
- Total: included flights plus accommodation plus that allowance, only when
  all included components are known and in the same currency. Preserve known
  subtotals and unknown components instead of treating unknown as zero.
- Check each total, flight, and hotel limit on its own scope and pricing basis.
  A nightly cap is checked against the room rate, not the entire stay. Flexible
  thresholds produce warnings rather than automatically rejecting an option.
- Support USD and EUR mock prices initially; no currency conversion. Currency
  mismatches or unsupported currencies yield unknown comparisons, not sums.
- With only category caps and no total budget, do not derive a food allowance
  from a hotel/flight cap. Show known costs and flag the missing allowance;
  individual category comparisons can still be known.
- If total constraints disagree on currency or inclusion scope, do not choose
  an allowance basis silently; flag ambiguity and leave the allowance unknown.

Example: USD 2000 total budget, USD 700 flights, USD 900 accommodation,
and USD 400 allowance gives USD 2000. Explicitly excluded flights do not enter
the compared total. An all-in estimate is approximate and does not verify
unmodeled fees, transfers, or other expenses; disclose those limitations.

## Result And Execution Contract

Use a discriminated structured result: `suggestion`, `clarification`, or
`error`. Suggestions may be partial, with destinations, reasoning, normalized
constraints, evidence IDs, assumptions/inferences, caveats, and itemized budget.
Return up to three ranked destination options, each with `rank`, destination
ID/name, selection rationale, and its own authoritative budget and caveats.
Preserve the five/six discovery candidates in trace context, not as additional
unranked public recommendations.
Each budget comparison is `within`, `over`, or `unknown`; unknown is not a fit.
Clarification contains questions and no fabricated priced itinerary. Error
contains a safe message and failure category, never credentials.

Every public result also includes a `summary` string: a short human-readable
overview alongside, not instead of, the structured fields. For suggestions,
cover selected destinations, duration/party size, calculated budget status,
and important defaults or missing costs. For clarification or errors, explain
what is needed or what prevented a suggestion.

Generate the summary in the orchestrator from the assembled result using simple
templates, after budget calculation. This avoids an extra model call and stale
model-written totals. Unknown costs must remain unknown in the summary; no
new destination, price, or affordability claim may appear only in prose.
The CLI keeps one JSON output containing both the summary and structured data.

Validate model-extracted constraints, orchestrator-built tool arguments,
returned/selected evidence and the assembled public result. Bound: at most
two model requests total (one extraction and one ranking), and fifteen tool invocations.
Six candidates can need one destination search plus six flight and six hotel
calls; the actual fixed discovery maximum is thirteen. Batch
independent flight/hotel calls under orchestrator control. Stage 2 has
tools disabled and shares the same remaining request deadline.
Invalid arguments, malformed final output, provider errors,
or exhausted limits return errors; no retries, including SDK automatic retries.
Explicitly disable the SDK's retry behavior. Detailed schemas are left to
the implementation plan. A schema cannot prove correct extraction from prose;
end-to-end evaluations check that behavior.

## Error Handling And Request Deadline

Apply one 60-second end-to-end deadline starting at `suggestTrip` entry. It
covers model calls, tool calls, validation, budget assembly, and summary
generation; it is not a new 60-second allowance for each operation. Track
remaining time with a monotonic clock and use a shared abort signal for model
requests and any asynchronous tool work. Stop scheduling calls when the
deadline expires. Ensure the orchestrator returns a timeout even if an injected
client/tool ignores cancellation; late completions must not change the result.
Clear the deadline timer when the request finishes normally or fails.

Each model call also gets a 20-second timeout by default, configurable to
15 seconds. Its effective allowance is the smaller of the model-call timeout
and the time remaining in the shared 60-second request deadline. A model-call
timeout ends the request with `model_timeout`; do not retry it. If the overall
deadline is reached, return `timeout` instead. Both stages use this policy.

Return `error` with a stable code and safe human-readable `summary`:

| Code | Meaning |
| --- | --- |
| `configuration_error` | Missing API key/model or invalid local configuration. |
| `provider_error` | OpenRouter call failed, including rate limiting or authentication failure. |
| `tool_error` | Unknown tool, invalid arguments, or unexpected tool execution failure. |
| `validation_error` | Malformed model output or invalid selected IDs/final result. |
| `execution_limit` | Model/tool invocation allowance exhausted. |
| `model_timeout` | One model call exceeded its shorter time allowance. |
| `timeout` | The overall request deadline expired. |

No-coverage results, missing flight origin, and unknown currency comparisons
are domain caveats or partial suggestions, not operational errors. Never return
raw provider messages, request headers, or secrets. Do not retry or present a
partially assembled result as a successful completed suggestion after timeout.
Each evaluation case has its own request deadline; the 60 seconds is not the
deadline for the entire evaluation batch.

## Lightweight Logging And Evaluation Context

Collect a structured in-memory trace per request using a small event collector,
not a logging framework or external service. The evaluator receives the trace
alongside the public result through an internal execution wrapper; the public
`suggestTrip` entry point still returns the structured result. An optional debug
sink writes sanitized events to stderr, leaving stdout as one valid JSON result.

Capture request/case ID, input, configured model, elapsed milliseconds, model
request start/end events labeled `discovery` or `ranking`, the actual model
used per stage, tool-call IDs/names/validated arguments, returned mock
evidence, validated extraction, before/after default facts, deterministic candidate
selection policy and evidence IDs (including empty lookups), orchestrator budget,
and the final outcome or safe error code. Do not log hidden model reasoning,
credentials, HTTP headers, raw provider payloads, or unvalidated model/error
text. Redact the configured API key from any recorded text. Preserve completed
events on failure or timeout and seal the trace when the request ends so late
callbacks cannot alter it. No trace collector state is shared between requests.

The evaluation report includes each case's sanitized input, result, and trace
context. Assertions use tool results and selected IDs to check price and climate
grounding, defaults, and exclusions. A grounding check must not trust the
model's own final claims as evidence. Report elapsed time and error categories
to explain failures. Evaluation artifacts may be written locally; they are
test reports, not application persistence or sessions. Document that they
contain request text and should not be used with sensitive travel information.

## Tests And Evaluation

Offline tests cover tool filtering, unsupported coverage, defaults, selected
ID validation, room/night arithmetic, the 20% allowance, exclusions, multiple
budget limits, currency mismatches, and summary consistency for known budgets,
unknown costs, disclosed defaults, clarification, and errors.
A controlled model client exercises
constraint extraction, deterministic tool execution, clarification, invalid output, and execution bounds without
an API key. Use fake timers and controlled unresolved promises to verify the
shared 60-second deadline, cancellation, no further calls after timeout, safe
error categories, late-result isolation, and timer cleanup. Tests do not wait
a real minute. Check trace ordering, retained failure context, secret redaction,
stdout/stderr separation, and grounding assertions against returned tool
evidence. No LLM judge is needed.

Add controlled two-stage tests for five/six discovered candidates, top-three
ranked selection, unique/subset IDs, fewer supported matches, explicit-city
requests, per-candidate budget preservation, and the shared deadline across
both stages. Trace-based evaluation checks candidate coverage and ranked output
without requiring every narrow request to produce six cities or three options.

Run the ten candidate cases in the requirements spec through the real model;
the minimum submission requirement remains five. Score two dimensions using
explicit assertions: constraint adherence and grounding/uncertainty handling.
Use passed assertions divided by applicable assertions for each dimension;
mark nonapplicable checks explicitly. Schema/call failures score zero in both
dimensions and remain in the aggregate denominator. Report per-case checks,
dimension means, errors, configured model, elapsed time, sanitized trace context,
and completed/attempted counts.
P2 preferences are separate diagnostics, not P1 score penalties. At least
one supported live case must demonstrate all three tools and computed costs;
honest unsupported answers alone are not a sufficient demonstration.

LLM-as-judge scoring and its model-family choice remain deferred P2. Token
usage and supplied provider cost are optional; never fabricate cost metadata.

## Delivery And Builder Latitude

Keep setup to installation, environment configuration, and one CLI command.
Document offline tests and live evaluation commands separately. Do not commit
keys, provider payloads containing secrets, or make git commits without the
user's request.

Suggested two-hour allocation: 15 minutes setup/contracts, 50 agent/tools,
35 tests/evaluation, 20 README and clean-start verification. Cut catalog
expansion and P2 features first. The low-level design fixes file ownership and
layout. The builder chooses exact catalog entries, schema field names, SDK
versions, and fixture-specific assertions
within this design. Design approval is required before writing an implementation
plan or product code.