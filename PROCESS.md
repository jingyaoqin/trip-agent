# Process And Decisions

## Annotated Prompt Highlights

The excerpts below come from my prompts in the local chat export. Ellipses omit
surrounding text; annotations describe the resulting decisions, not just what I
asked the coding assistant to do.

### 1. Set A Small Acceptance Boundary

> "we can design a good solution but ... we don't need to implement everything in these two hours"

**Intent:** Prioritize a typed single-turn answer, missing-information handling, a small eval and runnable setup over a complete travel product.
**Assistant response:** Proposed requirements, priorities and staged design before implementation.
**Decision:** Kept a CLI/function, sample travel data and explicit non-goals. No UI, real travel APIs, persistence or deployment; those would consume time without proving the core workflow.

### 2. Make Budget A Contract, Not A Number

> "The budget can be a total budget, or it can be a budget for flights, hotels, etc. The budget can also be in different currencies."

**Intent:** Prevent a hotel-night cap from becoming an all-in trip budget, or an unknown currency from silently becoming USD.
**Assistant response:** Expanded the schema to separate scope, basis, currency, hard caps, warning thresholds and exclusions.
**Decision:** Kept separate limits and integer minor units. No currency conversion; incompatible or missing costs stay unknown. This added schema complexity, but it protected the most consequential arithmetic.

### 3. Distinguish Missing Context From Missing Fields

> "we can just ask the customer back with clarification questions. But ... maybe we don't know the party size; we can just default it ... to a two-person trip."

**Intent:** Avoid turning every incomplete request into a questionnaire in a single-turn product.
**Assistant response:** Added clarification for context-free inputs and disclosed defaults for usable requests, including seven days and two travelers.
**Decision:** Kept explicit/inferred/default/unknown provenance. Partial child information must not become an invented complete party; missing quotes remain null, and inferred warmth is not an invented airport or exact date.

### 4. Reject A Fourth Tool For Arithmetic

> "I agree with the three tours, and for the budget calculation, we can do it in the orchestrator itself."

**Intent:** Separate external-looking evidence retrieval from calculations that TypeScript can perform exactly.
**Assistant response:** Retained destination search, flight estimates and accommodation search, with a deterministic budget module and a 20% food/activity allowance.
**Decision:** Rejected a standalone budget tool. The three tools own distinct catalog queries; budget code owns quantities, currencies and comparisons. The allowance is a disclosed assumption, not a quoted activity price.

### 5. Correct Who Controls Tool Calls

> "Yes, let's use the orchestrator-controlled pipeline instead. ... logging, and context that we can use for evaluation."

**Intent:** Correct the implementation after noticing Discovery was choosing tools rather than only extracting intent.
**Assistant response:** Acknowledged it had implemented an LLM-controlled loop, then replaced it with extraction, destination search, batched flight/hotel lookups, pricing and ranking.
**Decision:** Threw away the model-planned loop, not the schemas or tools. A fixed workflow made call counts, evidence provenance and failure paths inspectable; the LLM still interprets language and ranks supported candidates, but cannot invent quote IDs or prices.

### 6. Keep Prompts Local To Their Job

> "this promt is only for extraction of the user intent. I feel it has too much useless context"

**Intent:** Remove downstream architecture narration from a prompt whose only job is extracting intent.
**Assistant response:** Rewrote it into task, interpretation rules, output contract and complete typed examples; the examples were checked against the schema.
**Decision:** Kept provenance and budget semantics, removed orchestration commentary, and required the exact root envelope. Earlier I had also challenged the missing output shapes and requested the prompt-builder reference; formatting alone was not enough.

### 7. Limit Test Expansion, Not Verification

> "Don't do too much unit testing here. We don't need any unit test for implementation; we can do that later."

**Intent:** Stop test scaffolding from crowding out the working flow and live evaluation.
**Assistant response:** Deferred new unit-test files, reused and adapted existing checks, and continued typechecking, builds and focused SDK/live checks.
**Decision:** Accepted that tradeoff, not a claim of exhaustive coverage. The final existing suite has 48 passing tests, but I would still add focused budget/ranking boundary tests before treating this as production code.

### 8. Debug The Actual Failure, Not The Error Label

> "also debug this: ... Feb weekend from Seattle for 4, 2 adults 2 kids, under USD 10000."

**Intent:** Investigate a real CLI request that returned only `validation_error`.
**Assistant response:** Captured safe provider diagnostics: ERNIE exhausted 2,048 completion tokens on reasoning with no JSON. Disabling reasoning fixed that, then a regression check exposed lost weekend duration and an omitted numeric month for "Feb".
**Decision:** Kept the existing token/deadline limits rather than adding retries or increasing budgets. Added explicit weekend/month interpretation rules and the exact eval case; Seattle stayed a city, child ages stayed unknown, and unsupported flights did not become fabricated fares.

## Short Reflection

### Overall Approach

I deliberately spent nearly an hour on requirements, high-level design and
low-level design before moving into implementation. I wanted the budget rules,
missing-information policy, tool boundaries and output contract to be clear
before asking the assistant to write the application. This was a tradeoff:
less implementation time in exchange for a design I could explain and review.
I then used a Discovery checkpoint and let the assistant implement within those
boundaries, while staying close to the product rules, prompt contract and tool ownership. The
largest correction was replacing its tool-planning loop with a deterministic
workflow. That was a reason to challenge the generated design, not write a
longer prompt asking the model to behave like an orchestrator.

The code is organized around those responsibilities: tools retrieve catalog
evidence, the agent folder owns business rules, prompts own stage instructions,
and the LLM adapter owns provider details. I asked for that split rather than a
flat source folder or a general plugin framework.

### What I Reviewed And What I Trusted

My direct review concentrated on the specifications, tool flow, prompt contents,
output fields, configuration and observed CLI failures. The history shows me
challenging those surfaces; it does not support a claim that I read every line
of the generated implementation. I relied on the assistant and executable
checks for much of the SDK wiring, Zod plumbing and routine implementation.

The final review ran all 48 existing tests, typecheck and build. A fresh five-case
live report covered `minimal`, `multiple-limits`, `unsupported-origin`,
`no-coverage` and `seattle-weekend`: all passed constraint adherence and grounding.
Earlier runs exercised other cases, but I did not establish that all 25 current
cases pass together on the final free-model configuration. I also did not time
a clean-machine install or verify the travel catalog against real-world data.

The scores are useful but narrow: they check facts, evidence links, arithmetic,
unknowns and contract behavior, not whether a trip is genuinely desirable or
practical. A long-haul destination can still look plausible to the ranker for a
short weekend because reliable journey-time evidence is absent. The optional
judge adds subjective feedback, not a correctness certificate; free routing can
even put it in the same model family as the answerer.

### Cuts And What I Would Change Next Time

What I deferred was retries, more comprehensive error handling, broader test
coverage, stronger guarantees around sample-data quality and classification,
and a systematic security and privacy review.
The application has basic safe errors and deadlines, but not a complete recovery
policy or detailed failure diagnostics. The sample catalog is schema-validated,
but its accuracy, consistency and tag classifications need more systematic
checks. I would also test prompt-injection attempts, verify that credentials and
sensitive travel details cannot leak through responses or logs, and define
retention and redaction rules for evaluation reports. These were areas I chose
not to deepen within the remaining time, rather than features excluded by the
assignment itself.


### If This Served 10k Requests An Hour

1. **Cache repeated work.** Cache catalog lookups and, where requests are equivalent, model outputs to reduce latency and provider calls. Cache keys should include the relevant constraints and data, prompt and model versions; prices and availability would need short expiry periods if live data were introduced.
2. **Compare models and choose a better fit.** Run the same eval cases across several models, comparing extraction accuracy, ranking quality, structured-output reliability, latency and cost. Choose models for extraction and ranking based on those results rather than assuming one model is best for both, then load-test the selected configuration against the expected traffic.