# Trip Idea Requirements

**Created**: 2026-12-06  
**Status**: Full workflow and P2 preference/judge implementation available; 25 current eval fixtures plus a separate 20-case legacy runner. All stages use free routing with reasoning disabled. Seattle weekend regression passes live; broader live P2 validation remains incomplete.  
**Source**: Build task and scope discussion, including the approved tool-ownership revision.

## Scope Baseline

Build a small, single-turn travel suggestion agent within a two-hour
implementation and verification budget. Demonstrate real LLM interpretation and ranking,
structured output, honest handling of uncertainty, and a small evaluation
harness. Breadth and production readiness are not goals.

Confirmed constraints:

- TypeScript implementation with an LLM accessed through OpenRouter.
- The API key will be supplied later through environment configuration, not
  embedded in source or documentation.
- An orchestrator-controlled agent with three deterministic mock tools.
  The first LLM extracts constraints; the orchestrator controls tool execution,
  candidate assembly and budgets; the second LLM ranks grounded candidates.
  Native LLM-selected function calling is no longer required.
- Mock travel data only; a small catalog is sufficient.
- One natural-language request produces one response. Clarification questions
  are part of that response, not the start of a conversation.
- A function entry point or CLI is sufficient; no UI.

## User Scenarios & Testing

### Travel Suggestion (Priority: P1)

Given a request with enough information and relevant mock coverage, when the
agent processes it, then it returns a typed suggestion with destination choices,
reasoning, a rough budget, and caveats. Estimates are identified as mocks rather
than current prices or availability.

### Missing Information (Priority: P1)

Given an otherwise useful request with a noncritical gap, when the agent
processes it, then it applies a documented default, discloses the assumption,
and continues rather than returning only clarification questions. A single
missing field does not automatically block a suggestion.

When duration is unspecified, default to a one-week trip (seven days). Missing
exact dates do not prevent approximate suggestions; use a supplied month or
season, and leave exact dates unspecified. Do not replace an explicit duration
such as "long weekend" or "five days" with the one-week default. The conversion
from days to hotel nights remains a design decision and must be disclosed.

When party size is unspecified in an otherwise useful request, default to
two travelers and disclose that assumption. Preserve any explicit party size;
do not default a stated family of four to two. If partial party information is
given, preserve it and flag unresolved details rather than overwrite it.

Given a request with too little usable information, such as "Cheap.", return
a clarification result with questions about departure city, destination or
trip preferences, and budget. Defaults alone must not turn a request with no
usable travel context into a fabricated recommendation. Do not invent a
departure airport, exact dates, or budget, and do not present defaulted party
size as supplied information. Questions are returned in the single response;
no follow-up conversation is implemented.

### Budget Handling (Priority: P1)

Budget is the highest-priority constraint. Given a total trip budget, one or
more category budgets (such as flights or hotels), or both, when the agent
suggests a trip, then it evaluates each applicable limit separately and states
what is included. A nightly hotel cap is not a total accommodation budget;
a per-person flight cap is not a whole-party flight budget.

Budget amounts can use different currencies. Preserve the currency and pricing
basis of each limit and estimate. Do not silently assume an ambiguous currency,
add amounts in different currencies, or compare them without an explicit
conversion basis. When scope, currency, or required costs are unclear, ask or
flag the uncertainty rather than claim the trip fits the budget.

Hard limits and flexible warning thresholds must remain distinct. If an
estimate exceeds a limit, disclose the mismatch; if affordability cannot be
determined, say so.

### Geographic And Essential Constraints (Priority: P1)

Given a geographic constraint such as "somewhere in Europe", search and suggest
only cities in that region, or disclose that no supported options match. An
explicit destination such as Tokyo must not be replaced by an unrelated city.
Respect destination exclusions, supplied party size and timing, and explicit
must-have accommodation constraints, or disclose an unsupported constraint.
Unknown feasibility is not presented as a confirmed fit.

### Inferred Travel Preferences (Priority: P1)

Given "I want to escape the cold weather in New York City in December", infer
a warm-weather preference and use December in destination matching. Use mock
seasonal warmth tags or monthly temperatures to support the recommendation;
the model must not invent climate facts. Mark the warmth preference as inferred,
not explicitly supplied. Explicit user constraints override inferred preferences.
New York City provides origin-city context, not a specific departure airport.

### Detailed Preference Matching (Priority: P2)

After P1 is working, improve matching for subjective or fine-grained preferences
such as romantic, less touristy, walkable, great food, boutique style, and repeat
visits. These refinements are optional within the two-hour build. If a preference
is not evaluated, do not claim it was satisfied. Budget, geographic filtering,
basic warm-weather inference, and explicit must-haves remain P1.

### Evaluation (Priority: P1)

Given a configured model and API key, when the evaluation harness runs, then
it scores at least five requests using explicit assertions on at least two
dimensions and reports both per-case results and an aggregate summary.
Failures remain visible. Basic schema and budget validation remain P1.

### LLM-As-Judge Evaluation (Priority: P2)

Optionally use a second LLM to assess the agent's answers after the required
assertion-based evaluation is working. Choose the judge's model family once
the code is ready. Judge evaluation is not required for the two-hour submission
and does not replace the P1 harness or its objective checks.

### Local Setup (Priority: P1)

Given documented runtime prerequisites and an API key, when a developer follows
the README, then they can run a sample request in under five minutes. Tests
that do not require model access can run without the key.

### Evaluation Scenarios

Proposed fixture set: all seven supplied examples plus three focused cases from
the defaults and inference discussion. Inclusion does not require
comprehensive catalog coverage; an honest unsupported result is valid behavior.
Each case needs explicit expectations rather than an exact destination string.

| Case | Request | Primary checks |
| --- | --- | --- |
| Beach | Relaxing beach week in February under $2000 for two, leaving from JFK. Want a nice hotel. | Two travelers; total-budget scope; February/beach/hotel fit or disclosed mismatch. |
| Europe | Long weekend in Europe, flying from SFO. Walkable city, great food, boutique hotel under $300/night. | Europe and SFO; nightly hotel cap is not treated as the whole-trip budget; duration assumptions are explicit. |
| Family | Family of 4 (kids 6 and 9), warm weather over spring break, ~$5k all-in. Need a place with a pool. | Four travelers; pool requirement; all-in scope; missing origin and ambiguous spring-break dates are not invented. |
| Anniversary | Anniversary trip in May, somewhere romantic and not too touristy. We hated Santorini. Budget flexible but flag if it's blowing past $4k. | Santorini excluded; May and romantic preference considered; $4k is a warning threshold, not a hard cap; unknown total is flagged. |
| Lisbon Extension | I'll be in Lisbon Oct 10-13 for a wedding. Want to tack on 5 days somewhere nearby. Already have the flight to Lisbon. | Nearby extension for five days; existing flight to Lisbon not charged again; onward transport is distinguished. |
| Tokyo | Tokyo for 8 days in November, two adults, $6k budget excluding flights. We've been once before. | Tokyo retained; two adults and eight days; flights excluded from budget comparison; repeat visit considered. |
| Minimal | Cheap. | Useful clarification; no fabricated complete itinerary or confident total. |
| Default Duration | Beach trip in February from JFK for two, under USD 2000. | Disclosed seven-day default; no invented exact dates; suggestion attempted if mock coverage permits. |
| Default Party Size | Beach trip for seven days in February from JFK, under USD 2000. | Disclosed two-traveler default used in cost estimates; suggestion attempted if mock coverage permits. |
| Inferred Warmth | I want to escape the cold weather in New York City in December. | Warmth inferred and labeled; December-specific mock climate evidence; no invented departure airport. |

P2 preferences in these cases are diagnostic, not P1 acceptance gates. For
example, the Europe case gates on Europe and hotel budget scope; detailed food
and boutique-style matching can be deferred. A failure to meet an explicit
must-have must still be disclosed, even when mock coverage is limited.

Additional focused checks: unsupported destinations or routes, inconsistent
constraints, invalid model output, and budget arithmetic. Budget tests must
cover simultaneous total and category limits, nightly and per-person pricing,
explicit non-USD currencies, ambiguous currency, and mismatched currencies
between estimates and limits. Exact dates, nights, room count, and unspecified
currency must not become silent assumptions.

## Requirements

Requirements REQ-001 through REQ-017 and REQ-020 are P1: required for the submission.
REQ-018 and REQ-019 are P2 and may be deferred. Catalog expansion and presentation polish
are lower priority than P1 requirements.

- **REQ-001**: Accept one natural-language travel request and return one result
  without relying on conversation history or persisted state.
- **REQ-002**: Use a real LLM through OpenRouter to extract typed constraints
  or clarification questions. The orchestrator applies defaults, invokes
  destination search, batches flight/hotel lookups, validates evidence and
  calculates budgets before a separate LLM ranking stage. Both LLM stages
  have tools disabled and may use the same model with different prompts.
  Hardcoded complete responses alone do not satisfy the demonstration.
- **REQ-003**: Expose at least three callable tools whose combined behavior
  supports reasoning about destinations, flights, accommodation, and budget.
  All travel facts and prices originate in clearly identified mocks.
- **REQ-004**: Return a typed, structured result containing destination
  suggestions, reasoning, rough budget, caveats, and a human-readable summary
  when a suggestion is possible. Discovery should produce five or six distinct
  destinations when mock coverage and constraints permit; the ranking stage
  returns the top three in order, each with a rank and selection rationale.
  Return fewer rather than invent or duplicate candidates, violate geography,
  or replace an explicitly requested city. Rank using calculated budgets and
  returned tool evidence; unknown affordability must remain explicit.
  The summary must agree with the structured
  destinations, calculated costs, budget status, and important assumptions or
  unknowns; it must not introduce new facts. Support a structured clarification
  or limited-result outcome when a suggestion is not possible, with a summary
  explaining what information is needed. Validate output at runtime rather
  than trusting model JSON.
- **REQ-005**: Distinguish supplied facts, inferred preferences, documented
  defaults, and unknown information. Continue with disclosed defaults for
  noncritical gaps; ask, flag, or degrade for critical unknowns. Do not present
  an assumption or inference as a fact supplied by the requester.
- **REQ-006**: Enforce explicit geographic boundaries and destination choices
  in search and suggestions. Respect exclusions, supplied party size and
  timing, and explicit accommodation must-haves, or disclose that a constraint
  cannot be satisfied or verified.
- **REQ-007**: Give an itemized rough budget with currency and inclusion scope.
  Totals must agree with their components. Excluded or already-booked flights
  must not be charged in the wrong budget. Unknown costs must remain unknown
  rather than being silently represented as zero.
- **REQ-008**: Clearly identify estimates as mock data and disclose unsupported
  coverage. Do not claim live prices, availability, or a verified affordable
  trip when required costs are missing.
- **REQ-009**: Bound agent execution and return a clear failure or limited
  outcome for invalid output or an exhausted tool-call allowance. The exact
  call limit and error representation are design decisions. Apply a 60-second
  end-to-end deadline to each request, including all model and tool calls;
  do not reset the deadline for each call. Each model call also has a shorter
  timeout: 20 seconds by default, optionally 15 seconds, capped by the time
  remaining in the request. Distinguish a model-call timeout from expiry of
  the overall request deadline. On timeout, stop further work and
  return a structured timeout error with a human-readable summary. Distinguish
  configuration, provider, tool, validation, and execution-limit failures with
  safe error categories; never expose credentials or raw provider errors.
  Automatic retries, including SDK defaults, are out of scope.
- **REQ-010**: Provide automated, API-independent tests for tool behavior,
  structured-result validation, budget arithmetic, and missing-information
  handling. Test model integration with controlled responses where appropriate,
  including the shared request deadline, timeout cancellation, and error paths.
- **REQ-011**: Provide an evaluation harness with at least five cases, scored
  using assertions on at least two explicitly defined dimensions. It must be runnable against
  the actual configured OpenRouter model, not only canned agent responses.
- **REQ-012**: Produce a summary report with per-case scores, aggregate scores,
  failure details, and per-case execution context from request traces. Use
  actual tool calls and returned evidence to check grounding, not final prose
  alone. Invalid outputs and failed calls must not silently
  disappear from the report or make a partial run look fully successful.
- **REQ-013**: Provide a README covering prerequisites, installation, API-key
  configuration, model selection, a sample request, tests, and evaluation, with
  a path to the first run in under five minutes after prerequisites are met.
- **REQ-014**: Keep credentials outside source and reports. Missing API-key
  configuration must produce a clear setup error; local tests must not need it.
- **REQ-015**: Treat budget as a standalone constraint: support total and
  category-specific limits, including multiple limits in the same request.
  Preserve amount, currency, pricing basis, inclusions/exclusions, and whether
  each limit is hard or a flexible warning threshold. Evaluate limits separately.
  Support explicitly stated currencies beyond USD within documented mock
  coverage; flag ambiguous or unsupported currencies. Never sum or compare
  different currencies without a disclosed conversion basis; when conversion
  is unavailable, mark affordability as unknown rather than invent a rate.
- **REQ-016**: In an otherwise useful request, default unspecified duration to
  seven days and unspecified party size to two travelers, disclosing both when
  applied. Preserve explicit duration, party size, month, and season; exact
  dates may remain unknown for rough suggestions. Do not return only
  clarification questions solely because duration, exact dates, or party size
  are missing when a useful approximate suggestion is otherwise possible.
  Disclose any assumed hotel-night count. For a context-free request such as
  "Cheap.", return clarification questions rather than build a recommendation
  from defaults alone.
- **REQ-017**: Use the LLM to infer basic travel preferences from context, such
  as warmth from wanting to escape cold weather. Match inferred warmth against
  mock climate evidence for the relevant month or season. Label the inference,
  let explicit constraints override it, and flag missing climate coverage.
- **REQ-018 (P2)**: Improve matching for subjective and fine-grained preferences
  such as romance, crowd levels, walkability, food, hotel style, and repeat
  visits. These refinements may be deferred; unsupported matching must not be
  represented as verified satisfaction.
- **REQ-019 (P2)**: Optionally add LLM-as-judge scoring after the code is ready,
  selecting the judge's model family at that point. Keep judge scores separate
  from required assertion-based scores. Deferring this feature must not block
  running the P1 harness or basic schema and budget validation.
- **REQ-020**: Capture a lightweight structured per-request execution trace for
  debugging and evaluation: request/case ID, input, configured model, ordered
  model/tool events, tool arguments and returned mock evidence, extracted and
  normalized constraints, defaults/inferences, deterministic candidate/evidence
  selection policy, calculated budget, final outcome, elapsed
  time, and safe error categories. Preserve completed events on timeout/failure.
  Exclude credentials, HTTP headers, raw provider payloads, and hidden model
  reasoning. Keep debug output separate from the CLI's JSON response. This
  requires no logging service, database, or cross-request state.

### Key Entities

- **Travel request**: Original text and any extracted constraints, preserving
  the distinction between explicit information, inferred preferences,
  documented defaults, and unknowns.
- **Budget constraint**: An amount and currency with total or category scope,
  pricing basis (such as per night or per person), inclusions/exclusions, and
  hard-limit or warning-threshold semantics. A request may contain several.
- **Mock tool result**: Supported travel options or estimates with enough
  scope information to interpret them; can explicitly report no coverage.
- **Destination climate evidence**: Mock monthly temperatures or seasonal
  warmth tags used to support warm-weather matching, not live weather forecasts.
- **Agent result**: A suggestion, clarification, limited result, or clear
  failure with a runtime-validated structure. Exact schema is pending design.
- **Evaluation case**: Request, expected behaviors, scoring checks, and result.
- **Execution trace**: Ordered observable events and evidence for one request,
  available to the evaluation harness without creating a conversation session.

## Success Criteria

- A configured developer can run a request in under five minutes using the README.
- A live demonstration shows real LLM constraint extraction followed by
  orchestrator invocation of all three tools and LLM ranking of calculated
  candidate budgets; clarification-only cases skip tools and ranking.
- Returned suggestions pass runtime schema validation and budget totals agree
  with components in focused tests.
- Every result contains a human-readable summary consistent with its structured
  outcome; summaries never claim affordability when the budget is unknown.
- Focused budget checks distinguish total and category limits, pricing bases,
  and currencies; unresolved currency mismatches never produce a confirmed fit.
- The minimal request does not produce invented critical trip facts.
- A missing-duration case proceeds with a disclosed seven-day default rather
  than only asking questions; explicit durations are not overwritten.
- A missing-party-size case proceeds with a disclosed two-traveler default
  used consistently in estimates; explicit party sizes are not overwritten.
- Geographic filtering never presents an out-of-region city as a match.
- The cold-escape case infers warmth and supports it with December-relevant
  mock climate evidence, or explicitly reports missing coverage.
- An evaluation run includes at least five cases, two scoring dimensions,
  individual results, aggregate results, and explicit failures.
- Automated offline checks pass; live evaluation scores are reported honestly,
  without requiring a perfect score or hiding cases outside mock coverage.
- A stalled operation produces a structured timeout no later than the shared
  60-second request deadline; a stalled model call can time out sooner at its
  15/20-second call limit. Offline tests verify both limits without waiting
  a real minute.

## Proposed Evaluation Policy

The P1 harness uses explicit case-specific assertions, not a second model as
judge or exact prose matching. Constraint adherence and grounding/uncertainty
handling are the proposed two scoring dimensions; the exact rubric is pending.
Schema validity and budget arithmetic should also be reported as objective
checks. P1 scoring includes geographic adherence, disclosed defaults, and
grounded warmth inference; P2 preference checks are reported separately and
must not lower the P1 score. Thresholds and scoring scales will be settled
during design.

LLM-as-judge scoring is P2. Its model family will be chosen once the code is
ready; no judge-model selection or integration is required before P1 is built.

## Non-Goals And Scope Cuts

- No real travel data or third-party travel APIs.
- No UI, persistence, sessions, multi-turn conversation, accounts, or authentication.
- No deployment, caching, observability infrastructure, or retry mechanisms.
- No exhaustive worldwide catalog, booking, detailed daily itineraries, streaming,
  model fallback, or multi-agent architecture.
- No promise that every supplied example gets a complete priced recommendation.
- Do not sacrifice tests, evaluation, or clear caveats for more mock destinations.

## Decisions Reserved For Design

- Tool responsibilities, arguments, outputs, and shared mock catalog.
- Model choice, SDK, schema/testing libraries, and tool-loop bounds.
- Clarification versus partial-suggestion rules and final result schema.
- Additional safe defaults, critical-gap rules, and the representation of
  explicit facts versus defaults and inferences. Seven-day default duration
  and two-traveler default party size are agreed; exact dates are not
  manufactured. Requests with no usable travel context receive clarification
  questions instead of recommendations based only on defaults.
- Mock region metadata and month/season-specific climate tags or temperatures.
- Budget conventions: ranges, nights, rooms, and miscellaneous expenses;
  supported mock currencies and whether to provide explicit mock conversion
  or return unknown affordability for cross-currency comparisons.
- Exact evaluation assertions and scoring scale.

Deferred P2 decision: choose the evaluation judge's model family once the code
is ready, if there is time to add LLM-as-judge scoring. This is separate from
selecting the OpenRouter model that powers the travel agent.

Optional, only after required work: record token usage and cost if returned by
OpenRouter. Cost estimates, extra tracing, and additional mock coverage are not
requirements for the two-hour submission.