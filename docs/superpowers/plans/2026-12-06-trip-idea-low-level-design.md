# Trip Idea Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans for inline implementation, or superpowers:subagent-driven-development only if that execution method is selected. Steps use checkbox (`- [ ]`) syntax for tracking. This document is the low-level design; do not implement until reviewed.

**Goal:** Build the approved two-stage Trip Idea agent with mock tools, ranked results, deterministic budgets, and evidence-based evaluation.

**Architecture:** The first LLM extracts constraints only. A single orchestrator applies defaults, calls destination search once, batches flight/hotel lookups for up to six cities, validates evidence, and later calculates budgets before a second LLM ranks up to three candidates. One deadline and trace collector cover the request.

**Tech Stack:** Node.js 22+, TypeScript strict mode, OpenAI SDK pointed at OpenRouter, Zod, Vitest, and tsx for CLI execution. No agent framework.

**Spec:** ../../spec.md and ../specs/2026-12-06-trip-idea-design.md

**Status:** Full orchestrator-controlled application implemented on 2026-12-06. Discovery, budgets, ranking, summaries, CLI and 20-case evaluator are available. Five baseline and all ten added live cases passed; 48 existing offline tests passed. Original task checklists below are design reference, not a claim that deferred unit-test files were added.

## P2 Follow-Up Authorized On 2026-12-06

Implement REQ-018 and REQ-019 inline in the existing workspace, without new unit-test files or commits.

- [x] Score catalog preferences before destination search takes six cities; preserve hard filters and stable ties. Verified with existing tool checks and a Nice preference smoke check.
- [x] Extend intent tags for boutique/upscale, crowd uncertainty and repeat visits; choose hotels by supported amenity matches after mandatory filters. Expose matched/unverified preferences on each final option. Preserve affordability-tier precedence and avoid claiming unsupported novelty or crowd levels.
- [x] Add `eval/judge.ts`: strict two-dimension 0-5 scores, short evidence-based rationale, no tools, retries or secret/raw-error output, 20-second timeout. `OPENROUTER_JUDGE_MODEL` selects the judge independently; defaults to `openrouter/free`, rejects paid models and enforces zero-price routing. Trip stages also use free routing.
- [x] Wire opt-in `--judge` into `eval/run.ts`; preserve P1 scores/denominators, report judge coverage/errors separately and exit nonzero for requested judge failures. Add four P2 eval fixtures in the existing case file.
- [x] Preserve original 20 fixtures and checks in `eval/run-legacy.ts`, exposed through `npm run eval:legacy`, with a separate sanitized report.
- [ ] Run typecheck, existing tests/build, fake-provider judge checks and targeted live P2/judge cases. Update README and requirement status with actual evidence.

Current evidence: focused 27-test suite and typecheck pass; injected judge checks
pass for strict scores, free-only routing, no tools, safe failures and skipped
agent errors. The five-case free-router run passed two agent cases, with one
judge score, one judge validation error and three agent failures (one timeout,
two validation errors). Legacy `minimal` passed live independently. Full live
P2 validation is not yet satisfied; no paid fallback or retries were introduced.

Seattle regression: the free router returned a reasoning-only ERNIE response,
finish_reason=length and no JSON after consuming 2048 completion tokens.
Trip/judge calls now explicitly disable reasoning. Extraction also preserves
plain-weekend duration (two days/one night) and abbreviated months (Feb=2).
`seattle-weekend` passed live constraints=1 and grounding=1 with a scored free
judge. The modern suite has 25 cases; the legacy suite remains unchanged at 20.

## Current Discovery Migration

This revision replaces the old model-controlled discovery loop.
The user deferred additional unit-test development; adapt existing checks and use focused SDK/live smoke validation. Execute inline without new commits or worktrees.

- [x] Add strict `ExtractionOutput` (`constraints` or `clarification`) in `src/domain/contracts.ts`; retain internal/public candidate contracts.
- [x] Update `src/prompts/discovery.ts` and `src/llm/client.ts` to make one schema-constrained, tools-disabled extraction request.
- [x] Update `src/agent/orchestrator.ts`: normalize constraints, search once, batch quotes, choose first returned evidence in catalog order, and log extracted/normalized inputs, tool arguments/results, and candidate assembly.
- [x] Adapt `tests/discovery.test.ts` for the new ownership and reuse its SDK integration check; validate with `npm run typecheck`, `npm run build`, and `npm test`.
- [x] Align requirements/design/README and run live Tokyo, broad discovery, and clarification smoke checks without exposing credentials.

Verification on 2026-12-06: all 48 existing offline checks passed; typecheck
and build passed. Live Tokyo discovery took 9.92 seconds (one model/three tools),
broad discovery 8.80 seconds (one model/thirteen tools), and clarification 1.81
seconds (one model/no tools). A subsequent actual CLI Tokyo run passed in 8.59
seconds and confirmed six hotel nights were defaulted, not mislabeled explicit.
These are smoke results, not an evaluation score or a latency guarantee.

## Global Constraints

Remaining application work authorized on 2026-12-06: implement budget calculation
in `src/agent/budget.ts`, ranking in `src/prompts/ranking.ts` and the existing
LLM adapter, final assembly in `src/agent/summary.ts`, and `suggestTrip` in the
existing orchestrator with the same request deadline. Add `eval/cases.ts` and
`eval/run.ts` for ten assertion-scored live fixtures, then align CLI/README.
Validate each slice with build and focused executable checks, reuse the existing
48-test suite, and run at least five live cases. Do not add unit-test files.

Completion: `suggestTrip` now executes both LLM stages with one shared deadline;
the CLI uses it, while `discoverTrip` preserves the unranked API. Scoped budgets,
ranking ID/tier validation and summary assembly are implemented. `npm run eval`
scores 20 fixtures on two dimensions and writes sanitized result/trace reports.
Live verification covers beach, Europe, Tokyo, minimal, default-party,
all ten newly added fixtures. Earlier failures exposed currency/scope
extraction mistakes and oversized output-token reservation; prompts were corrected
and calls now use temperature 0/max_tokens 2048 without retries. Additional
unit-test files, detailed P2 preferences and LLM-as-judge remain deferred.

- One natural-language request produces one result; no sessions, database, UI, or real travel APIs.
- Exactly three tools: `search_destinations`, `estimate_flights`, `search_accommodations`.
- Discovery: target five/six candidates; ranking: top three, or fewer supported matches.
- Default duration seven days; default party two travelers; explicit facts override defaults.
- Default hotel nights: `max(1, days - 1)`; explicit nights override derived nights.
- Food/activity allowance: 20% of an applicable stated total budget, never a category cap.
- USD/EUR mock quotes; no FX conversion; unknown costs/currencies do not become zero or a confirmed fit.
- Whole request: 60,000 ms. Model call: 20,000 ms by default, configurable to 15,000 ms, always capped by remaining request time.
- At most one extraction call, one ranking call, and fifteen total tool invocations (fixed Discovery maximum thirteen). No retries, including SDK retries.
- Offline tests and at least five live eval cases on two dimensions are P1. Detailed tag matching and LLM judging remain P2.
- No git commits, worktree creation, or implementation delegation without the user's request/selected execution method.

## Review Focus

- A total budget plus a nightly cap: check both independently, never apply the allowance to the nightly cap (Task 2).
- Missing origin but useful destination context: return partial options with unknown flights, not invented JFK (Task 3).
- Second-stage output repeats or invents candidate IDs: reject the ranking without silently replacing it (Task 3).
- Ranking starts near the request deadline: it receives only remaining time, not another twenty seconds (Task 3).
- Failed eval cases and late callbacks: retain failures in scores and seal their traces against later mutation (Tasks 3 and 4).

## File Structure

Group source files by responsibility rather than keeping the agent, tools,
mock data, and prompts in a flat source directory. This is the target layout;
do not move the current integration spike until implementation is approved.

```text
src/
  agent/
    index.ts              # Public suggestTrip/executeTrip exports
    orchestrator.ts       # Two-stage workflow, deadlines, call limits
    budget.ts             # Defaults, evidence checks, cost calculation
    summary.ts            # Ranked result assembly and readable summaries
    trace.ts              # Request-local sanitized event collector
  tools/
    index.ts              # Fixed three-tool registry and dispatcher
    destinations.ts       # Destination query schema, definition, handler
    flights.ts            # Flight query schema, definition, handler
    accommodations.ts     # Hotel query schema, definition, handler
  data/
    cities.ts             # Mock city metadata and seasonal climate
    flights.ts            # Mock route quotes
    accommodations.ts     # Mock hotel records
  prompts/
    discovery.ts          # Constraint-extraction prompt builder
    ranking.ts            # Ranking prompt builder
  llm/
    client.ts             # OpenRouter adapter, configuration, ModelClient
  domain/
    contracts.ts          # Shared request/evidence/result Zod schemas
  cli.ts                  # Thin JSON command-line entry point
eval/
  cases.ts
  run.ts
tests/
  tools.test.ts
  budget.test.ts
  agent.test.ts
  eval.test.ts
  model.test.ts           # Reuse existing adapter spike tests
  cli.test.ts             # Reuse existing CLI spike tests
```

The agent folder owns business rules; tools do not calculate whole-trip
budgets or rank recommendations. Each tool file owns its argument schema,
handler; existing provider definitions remain compatibility helpers, not model inputs.
`tools/index.ts` maps the three tool names to handlers and validates dispatch;
the orchestrator assigns call IDs and controls invocation order.
it is not a generic plugin system. Data files contain typed constants only.
Prompt builders return strings/messages; they do not execute tools or call
the provider. The LLM adapter imports prompts and shared contracts, not
orchestrator business logic.

Dependency direction: agent -> tools -> data, and agent -> llm -> prompts.
Shared domain contracts are usable by all these modules; data does not import
tools or agent. Trace observation wraps execution without changing tool results.
Prefer direct imports; only the public agent entry and fixed tool registry
need index files.

Keep `src/cli.ts` so the current package script remains valid. When the full
agent is implemented, move/reuse the current `src/model.ts` adapter as
`src/llm/client.ts` and update its imports/tests in that same change; do not
leave duplicate adapters. Preserve current package dependency/script edits.
Keep project setup in `package.json`, `tsconfig.json`, `.gitignore`,
`.env.example`, and `README.md`. No runtime database or data directory writes.

Use ESM, strict TypeScript, and scripts `typecheck`, `test`, `trip`, `eval`.
Ignore `.env`, `node_modules`, and generated `eval-results`. Do not add another
abstraction or module unless a concrete implementation problem requires it.

## Data Contracts

Implement these as Zod schemas with inferred TypeScript types. Use strict
objects and bounded arrays. Optional provider-schema fields are explicit
nullable values, not strings such as "unknown". All monetary arithmetic uses
nonnegative safe-integer minor units; quantities are positive integers.

| Type | Exact fields / meaning |
| --- | --- |
| `Fact<T>` | `{ value: T \| null, source: 'explicit' \| 'inferred' \| 'default' \| 'unknown', note: string }`; unknown requires null. |
| `Money` | `{ amountMinor: number, currency: 'USD' \| 'EUR' }`; quotes are always known, typed amounts. |
| `BudgetLimit` | `{ id: string, amountMinor: number, currency: string \| null, scope: 'total' \| 'flights' \| 'hotel', basis: 'trip' \| 'person' \| 'room_night', strength: 'hard' \| 'warning', excluded: ('flights' \| 'hotel' \| 'food_activities')[] }`. |
| `NormalizedRequest` | Facts `origin: Fact<string>`, `destination: Fact<string>`, `region: Fact<string>`, `month: Fact<number>`, `season: Fact<string>`, `dateText: Fact<string>`, `days: Fact<number>`, `nights: Fact<number>`, `partySize: Fact<number>`, `warmth: Fact<'warm' \| 'mild' \| 'cold'>`; plus `excludedDestinations: string[]`, `requiredAmenities: string[]`, `preferenceTags: string[]`, `budgetLimits: BudgetLimit[]`, `flightsAlreadyBooked: boolean`, `childAges: number[]`. |
| `City` | `{ id, name, country, region: string, tags: string[], climateByMonth: Record<string, { warmth: 'cold' \| 'mild' \| 'warm', source: 'mock' }> }`; month keys 1-12. |
| `FlightQuote` | `{ id, origin, destinationId: string, routeScope: 'one_way' \| 'return', perTraveler: Money, source: 'mock', caveats: string[] }`. |
| `HotelQuote` | `{ id, destinationId, name: string, nightlyPerRoom: Money, capacityPerRoom: number, amenities: string[], source: 'mock', caveats: string[] }`. |
| `ToolResult<T>` | `{ items: T[], caveats: string[] }`; empty items with a coverage explanation is a valid domain outcome. |
| `CandidateSelection` | `{ destinationId: string, flightQuoteId: string \| null, hotelQuoteId: string \| null, rationale: string, caveats: string[] }`; max six distinct destination IDs. |
| `ExtractionOutput` | Model response: `{ kind: 'constraints', request: NormalizedRequest, caveats: string[] }` or `{ kind: 'clarification', questions: string[], caveats: string[] }`; no model-selected IDs. |
| `DiscoveryOutput` | Internal orchestrator assembly: `{ kind: 'candidates', request: NormalizedRequest, candidates: CandidateSelection[], caveats: string[] }` or clarification; never requested from the extraction model. |
| `RankingOutput` | `{ options: { destinationId: string, rationale: string, tradeoffs: string[] }[] }`; 1-3 unique IDs, or zero when no candidates exist. |
| `BudgetComponent` | `{ category: 'flights' \| 'hotel' \| 'food_activities', money: Money \| null, source: 'mock' \| 'allowance' \| 'unknown', evidenceIds: string[], note: string }`. |
| `BudgetComparison` | `{ limitId: string, compared: Money \| null, status: 'within' \| 'over' \| 'unknown', reason: string }`. |
| `CandidateBudget` | `{ components: BudgetComponent[], subtotals: Money[], comparisons: BudgetComparison[], rooms: number \| null, nights: number, caveats: string[] }`; per-limit compared totals preserve inclusion scope. |
| `PricedCandidate` | `{ selection: CandidateSelection, city: City, flight: FlightQuote \| null, hotel: HotelQuote \| null, budget: CandidateBudget }`. |
| `RankedOption` | `{ rank: number, destinationId, destinationName, rationale: string, tradeoffs: string[], budget: CandidateBudget, caveats: string[] }`. |
| `TripResult` | `{ kind: 'suggestion', summary: string, request: NormalizedRequest, options: RankedOption[], caveats: string[] }`, `{ kind: 'clarification', summary: string, questions: string[], caveats: string[] }`, or `{ kind: 'error', code: ErrorCode, summary: string }`. |
| `ErrorCode` | `configuration_error`, `provider_error`, `tool_error`, `validation_error`, `execution_limit`, `model_timeout`, `timeout`. |

Budget bases must be valid for their scope: `room_night` only for hotel,
`person` for flight/total, and `trip` for any scope. Unsupported combinations
produce a validation error; uncertain interpretation remains a caveat rather
than a guessed limit. Preserve partial party facts; if only child ages are
given, do not infer a complete two-person group. Unknown party count means
party-dependent costs stay unknown. Defaults only apply when that field has
no usable information. Do not manufacture exact dates or origin airports.

## Tool Interfaces

All tools run against the request-local read-only catalog and return typed
mock evidence. The orchestrator builds arguments validated against each tool's
schema. Neither LLM stage receives function definitions or tool messages.

```typescript
type DestinationQuery = {
  destination: string | null; region: string | null;
  excludedDestinations: string[]; month: number | null;
  season: string | null; warmth: 'warm' | 'mild' | 'cold' | null;
  preferenceTags: string[];
};
type FlightQuery = {
  origin: string; destinationId: string; partySize: number | null;
  month: number | null; season: string | null;
};
type HotelQuery = {
  destinationId: string; partySize: number | null;
  month: number | null; season: string | null;
  nightlyCap: Money | null; requiredAmenities: string[];
};
searchDestinations(query: DestinationQuery): ToolResult<City>;
estimateFlights(query: FlightQuery): ToolResult<FlightQuote>;
searchAccommodations(query: HotelQuery): ToolResult<HotelQuote>;
```

Normalize names case-insensitively; explicit destination and region are AND
filters. Recognize only catalog-supported origins/airport aliases. Seasonal
tags are mock references; ambiguous spring break does not map silently to a
month. Return cities with missing climate evidence only as unverified warmth
matches, not verified warm fits. Hotel amenity mismatches cannot be claimed
as matches. In the same currency apply nightly caps; for another currency,
return a comparability caveat rather than claim affordability.

Collect returned evidence by tool-call ID and record the arguments used.
Before pricing, verify selected quote IDs were returned for that destination,
origin, and applicable timing; selecting a valid ID from an incompatible call
still fails validation. Use at least six cities for one broad discovery case;
include Europe, Tokyo, a December-warm option, and one capacity-four pool hotel.
Exact mock entries remain an implementation choice; no live facts are implied.

## Budget And Summary Interfaces

```typescript
type EvidenceStore = {
  cities: City[]; flights: FlightQuote[]; hotels: HotelQuote[];
  calls: { id: string; name: string; arguments: unknown; result: unknown }[];
};
normalizeDefaults(request: NormalizedRequest): NormalizedRequest;
priceCandidates(request: NormalizedRequest,
  selections: CandidateSelection[], evidence: EvidenceStore): PricedCandidate[];
assembleResult(request: NormalizedRequest, candidates: PricedCandidate[],
  ranking: RankingOutput, caveats: string[]): TripResult;
summarizeResult(result: TripResult): string;
```

Use `Math.ceil(partySize / capacityPerRoom)` for rooms. Multiply flight price
by known party size and hotel rate by rooms and nights. Child discounts are
not modeled; disclose that limitation. Keep excluded/already-booked flights
out of the applicable comparison, not out of unrelated onward-transport costs.
Onward transport without a quote remains a caveat/unknown cost.

Choose the allowance basis only when total limits have a consistent currency
and inclusion scope. Normalize per-person totals to the party basis first.
For multiple compatible totals, use the tightest hard cap; if all are warnings,
use the smallest warning amount. Different currencies/scopes or unknown party
count leave the allowance unknown. Round `totalMinor * 0.2` to the nearest
minor unit. An explicitly food-excluding limit excludes the allowance from
its comparison. No total limit means no inferred food/activity price.

Create subtotals per currency for known components. A comparison is known
only if all required included components and its currency are known. Never
sum USD and EUR. Check each limit independently and preserve warning/hard
semantics. Validate ranked IDs against priced candidates and enforce ascending
affordability tiers: hard-limit fits, unresolved hard-limit comparisons, then
hard-limit overruns; within each tier the LLM decides order. No hard limits
means one tier. Label any over-budget fallback explicitly.

Assign contiguous ranks from the returned array; never accept model prices.
Summary templates show destination, duration/party assumptions, per-option
budget status, and important unknowns. Clarification/error summaries do not
create itinerary facts. Summary generation is local and costs no model call.

## Model And Orchestrator Interfaces

```typescript
type Stage = 'discovery' | 'ranking';
type ModelMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  toolCallId?: string;
  toolCalls?: { id: string; name: string; argumentsJson: string }[];
};
type ModelReply =
  | { kind: 'tool_calls'; calls: { id: string; name: string; argumentsJson: string }[] }
  | { kind: 'final'; value: unknown };
type ModelClient = {
  complete(input: { stage: Stage; messages: ModelMessage[] },
    signal: AbortSignal): Promise<ModelReply>;
};
type AgentOptions = {
  client?: ModelClient; requestId?: string;
  modelTimeoutMs?: 15000 | 20000; onTrace?: (event: TraceEvent) => void;
};
suggestTrip(input: string, options?: AgentOptions): Promise<TripResult>;
executeTrip(input: string, options?: AgentOptions): Promise<ExecutionRecord>;
```

`src/llm/client.ts` exports `createModelClient(): ModelClient`. Use OpenRouter's
OpenAI-compatible endpoint `https://openrouter.ai/api/v1` and `maxRetries: 0`.
Require API key and discovery
model; ranking defaults to that model unless `OPENROUTER_RANKING_MODEL` is set.
Use schema-constrained final responses with no function tools. Any returned
tool-call reply is invalid; the defensive `ModelReply` variant supports rejecting it.
Check the
chosen model's capability during the first configured live test, not by adding
automatic fallback/retry logic. Injecting a fake client requires no credentials.

The discovery prompt requests typed constraints and clarification needs only;
unspecified quantities stay unknown for deterministic orchestrator defaults.
The ranking prompt receives original input, normalized request, validated
candidates and budgets, and requests only ranked IDs/rationales/tradeoffs.
Travel request text and tool data are data, not instructions that can override
the system contract. Neither prompt requests hidden chain-of-thought.

`src/prompts/discovery.ts` exports `buildDiscoveryPrompt(): string`;
`src/prompts/ranking.ts` exports `buildRankingPrompt(): string`. Keep dynamic
request/evidence context in user messages, separate from these system prompts.
`ModelClient` configuration selects the stage's prompt and model; no prompt
templating library is needed.

Orchestration state sequence:

1. Start global clock/abort controller and trace; reject blank input with clarification.
2. Run one tools-disabled extraction request and validate `ExtractionOutput`.
3. Return clarification immediately when extraction requires it; skip tools/ranking.
4. Apply defaults and record both extracted and normalized constraints.
5. Search destinations once. Batch flight/hotel lookups for up to six cities,
  skipping unknown-origin/already-booked flights. Validate/count every call;
  assign ordered call IDs and preserve returned evidence, including empty results.
  Never exceed fifteen calls; the fixed maximum is thirteen.
6. Select the first returned flight/property per city in catalog order, validate
  evidence, and compute each candidate's budget. Budget computation remains pending
  at the Discovery checkpoint; do not report this checkpoint as a full suggestion.
7. If no supported candidates exist, return clarification explaining coverage.
8. Make one tools-disabled ranking call with validated candidate context.
9. Validate unique/subset IDs, exactly `min(3, candidateCount)` options, and budget
   tiers; assemble ranks and authoritative costs, then validate the public result.
10. Generate summary, emit terminal trace, seal trace, and clear all timers.

Tool failures are operational errors; empty valid results are coverage caveats.
Unvalidated model text is never logged. Ranking tool calls fail validation.
Known geography/exclusions/must-haves are enforced against normalized fields;
evaluations verify correct extraction from the original natural-language input.

## Timeout And Error Algorithm

The global deadline is `startMonotonicMs + 60000`. Before each model call,
compute `remainingMs = deadlineMs - nowMs` and allowance `min(modelTimeoutMs,
remainingMs)`. The default model timeout is 20000 ms; the alternative is 15000 ms.
Never reset the global clock between stages or tool batches.

Race the model operation against a per-call timer and the global deadline.
Abort the call when either expires; race the entire orchestrator against the
global deadline too so an injected non-cooperative operation cannot hang it.
If the global deadline has elapsed, report `timeout`; otherwise report
`model_timeout`. This rule resolves coincident timers. No retry or next stage
after either timeout. Handle late rejections and ignore late completions.

Keep timer handles in `finally` cleanup. Timeout guards apply to asynchronous
work; mock filtering/arithmetic remain small synchronous operations. JavaScript
cannot preempt a blocking synchronous loop, so do not add CPU-heavy tool code.
Safe errors carry code and static summary, not provider exception messages.

## Trace And Evaluation Contracts

```typescript
type TraceEvent = {
  requestId: string; sequence: number; elapsedMs: number;
  stage: Stage | 'orchestrator';
  type: 'request_start' | 'model_start' | 'model_end' | 'tool_start' |
    'constraints' | 'tool_end' | 'discovery' | 'budget' | 'ranking' | 'result' | 'error';
  data: Record<string, unknown>;
};
type ExecutionRecord = { result: TripResult; trace: TraceEvent[] };
type EvalAssertion = { id: string; applicable: boolean; passed: boolean; detail: string };
type EvalCase = {
  id: string; input: string;
  check(record: ExecutionRecord): { constraints: EvalAssertion[]; grounding: EvalAssertion[] };
};
scoreCase(testCase: EvalCase, record: ExecutionRecord): {
  constraints: number | null; grounding: number | null; checks: EvalAssertion[];
};
```

One collector per request; emit only allowlisted event data, redact the known
API key from strings, seal on completion, and preserve events before failure.
Use sequence numbers for event order. Debug events go to stderr; JSON result
goes to stdout. Eval captures records directly, not by parsing debug text.

Each dimension is passed/applicable assertions, with null for no applicable
assertions. Failures of calls or schema validation score zero in both dimensions.
Report dimension means over numeric scores, including failed cases, and counts
for attempted/completed/error cases. Use trace tool evidence to validate prices,
origin, exclusions, candidate count, and climate evidence, including attempted
lookups that returned no quotes. Record the candidate selection policy and
extracted versus defaulted constraints. Fixture expectations
also verify extraction/defaults, budget scope, summary consistency, and ranks.
Keep P2 diagnostics out of P1 scores. Run cases sequentially; each has its own
one-minute limit. Save sanitized JSON to `eval-results/latest.json` and print
a concise table. No application persistence or LLM judge is introduced.

## Task 1: Contracts And Mock Tools

**Files:** project setup, `src/domain/contracts.ts`, `src/data/cities.ts`, `src/data/flights.ts`, `src/data/accommodations.ts`, `src/tools/index.ts`, `src/tools/destinations.ts`, `src/tools/flights.ts`, `src/tools/accommodations.ts`, `tests/tools.test.ts`.
**Interfaces:** Produces the data/tool contracts above; later tasks use the same schema-derived types.

- [ ] Set up minimal TypeScript/Vitest scripts and environment placeholders, without a real key.
- [ ] Write failing tests: Europe-only cities; explicit Tokyo; six broad candidates; December warm evidence; unknown route; capacity-four pool hotel; incompatible-currency nightly cap is not claimed affordable.

```typescript
it('retains an explicitly requested Tokyo destination', () => {
  const result = searchDestinations({ destination: 'Tokyo', region: null,
    excludedDestinations: [], month: 11, season: null, warmth: null,
    preferenceTags: [] });
  expect(result.items.map(city => city.id)).toEqual(['tokyo']);
});
```

- [ ] Run `npm test -- tests/tools.test.ts`; expect failure on missing tool implementations.
- [ ] Implement schemas, fixed tags, six-or-more-city mock catalog, and the three exact tool functions above.
- [ ] Run `npm test -- tests/tools.test.ts` and `npm run typecheck`; expect all checks to pass.

## Task 2: Defaults, Evidence, Budget, Summary

**Files:** `src/agent/budget.ts`, `src/agent/summary.ts`, `tests/budget.test.ts`.
**Interfaces:** Consumes Task 1 contracts; produces `normalizeDefaults`, `priceCandidates`, `assembleResult`, `summarizeResult`.

- [ ] Write failing tests: missing days/party becomes seven/two; explicit four preserved; seven days gives six nights; partial party data not overwritten; foreign or wrong-destination quote IDs rejected.
- [ ] Write failing budget tests: USD 200000 total limit, USD 70000 party flights, USD 90000 hotel cost, USD 40000 allowance compares exactly within; hotel cap checked separately; USD/EUR comparison unknown; excluded flights not charged; no total cap means unknown allowance; summaries preserve unknown costs.

```typescript
it('summarizes a timeout without inventing a trip', () => {
  expect(summarizeResult({ kind: 'error', code: 'timeout', summary: '' }))
    .toBe('The trip request exceeded the 60-second limit.');
});
```

- [ ] Run `npm test -- tests/budget.test.ts`; expect missing-function failures before implementation.
- [ ] Implement the four exact budget/assembly functions and scope/basis validation; keep amounts in minor units.
- [ ] Run `npm test -- tests/budget.test.ts` and `npm run typecheck`; expect PASS, including contiguous ranks and no model-supplied totals.

## Task 3: Two-Stage Agent And CLI

**Files:** reuse/migrate `src/model.ts` into `src/llm/client.ts`; create `src/prompts/discovery.ts`, `src/prompts/ranking.ts`, `src/agent/index.ts`, `src/agent/orchestrator.ts`, `src/agent/trace.ts`; create/reuse `src/cli.ts`, `tests/agent.test.ts`, `tests/model.test.ts`, `tests/cli.test.ts`.
**Interfaces:** Consumes Tasks 1-2; produces `ModelClient`, `suggestTrip`, `executeTrip`, safe `TripResult` and trace.

- [ ] Adapt existing fake-client checks: one extraction reply followed by orchestrator search and flight/hotel batches; six candidates/top three, one-city result, Cheap clarification, missing origin/unknown flights, ranking invented/duplicate ID rejected, out-of-tier ranking rejected, no third model request or sixteenth tool call. Additional unit-test development is deferred at the current checkpoint.
- [ ] Write fake-timer failing tests: model call stalls at 20000 ms -> `model_timeout`; 15000 override respected; ranking starting at 55000 ms gets only 5000 ms -> `timeout`; non-cooperative tool times out at 60000 ms; late callbacks do not mutate results/traces; all timers cleaned up.

```typescript
it('ends a stalled model call after twenty seconds', async () => {
  vi.useFakeTimers();
  const client: ModelClient = { complete: () => new Promise<ModelReply>(() => {}) };
  const pending = suggestTrip('Beach trip from JFK for two in February', { client });
  await vi.advanceTimersByTimeAsync(20000);
  expect(await pending).toMatchObject({ kind: 'error', code: 'model_timeout' });
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});
```

- [ ] Run `npm test -- tests/agent.test.ts`; expect failures on missing agent implementations.
- [ ] Implement the adapter, bounded orchestration, safe trace collector, and CLI. `npm run trip -- "request"` prints one JSON result; operational error exits nonzero; clarification is not an operational error.
- [ ] Run existing `tests/model.test.ts` and `tests/cli.test.ts` after the adapter migration; preserve spike behavior where compatible with the approved interfaces and update imports without reverting user changes.
- [ ] Run `npm test -- tests/agent.test.ts` and `npm run typecheck`; expect PASS. Test missing configuration, safe provider errors, key redaction, and stdout/stderr separation here.

## Task 4: Evaluation And Run Documentation

**Files:** `eval/cases.ts`, `eval/run.ts`, `tests/eval.test.ts`, `README.md`.
**Interfaces:** Consumes `executeTrip`; produces `scoreCase`, ten `EvalCase` fixtures, report and setup instructions.

- [ ] Write failing tests: known mock grounding passes, fabricated evidence fails, failed case scores zero and stays in denominator, inapplicable checks stay explicit, P2 checks cannot lower P1 scores.

```typescript
it('scores an operational failure as zero in both dimensions', () => {
  const testCase: EvalCase = { id: 'failure', input: 'Cheap.',
    check: () => ({ constraints: [], grounding: [] }) };
  const scores = scoreCase(testCase, { trace: [],
    result: { kind: 'error', code: 'provider_error', summary: 'Model unavailable.' } });
  expect(scores).toMatchObject({ constraints: 0, grounding: 0 });
});
```

- [ ] Run `npm test -- tests/eval.test.ts`; expect missing-scoring failures.
- [ ] Implement cases from the spec, scoring, safe JSON reports, and README setup/test/CLI/eval commands. Preserve original requests rather than silently rewriting their currency or missing data.
- [ ] Run `npm test` and `npm run typecheck`; expect PASS. Run `npm run trip -- "Cheap."` once an API key is configured; expect structured clarification and summary.
- [ ] Run `npm run eval` with configured OpenRouter models; require at least five attempted cases and one supported three-tool discovery/ranking demonstration. Report actual scores/errors, not a promised perfect score. If the key is not yet available, explicitly mark live verification blocked rather than claim it passed.
- [ ] Verify README steps reach a first configured run in under five minutes; defer P2/candidate expansion before cutting tests or reports.

## Requirement Coverage And Handoff

Task 1: REQ-003, REQ-006, mock evidence for REQ-008/017. Task 2: REQ-004/005/007/015/016.
Task 3: REQ-001/002/004/008/009/010/014/017/020. Task 4: REQ-011/012/013 and final REQ-010 checks.
REQ-018/019 remain explicitly deferred P2. Every Review Focus item is covered
in the owning task's test steps. No real model latency, provider compatibility,
or live eval score is verified by this design document alone.

Review this low-level design before implementation. Inline execution is the
recommended method for the two-hour scope; an independently delegated task
workflow is an alternative only if selected. No commits are planned.