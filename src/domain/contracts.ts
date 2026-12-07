import { z } from 'zod';

const quantity = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const moneySchema = z.strictObject({ amountMinor: amount, currency: z.enum(['USD', 'EUR']) });
export const warmthSchema = z.enum(['cold', 'mild', 'warm']);
export const tags = ['beach', 'historic_sites', 'museums', 'hiking', 'nightlife', 'food',
  'architecture', 'nature', 'romantic', 'quiet', 'lively', 'family_friendly', 'walkable', 'public_transit',
  'boutique', 'upscale', 'less_touristy', 'repeat_visit'] as const;

function fact<Value extends z.ZodType>(value: Value) {
  return z.strictObject({ value: value.nullable(),
    source: z.enum(['explicit', 'inferred', 'default', 'unknown']), note: z.string() })
    .refine(item => (item.source === 'unknown') === ((item as Record<string, unknown>).value === null), 'Unknown facts must have null values.');
}

export const requestSchema = z.strictObject({
  origin: fact(z.string().min(1)), destination: fact(z.string().min(1)), region: fact(z.string().min(1)),
  month: fact(z.number().int().min(1).max(12)), season: fact(z.string()), dateText: fact(z.string()),
  days: fact(quantity), nights: fact(quantity), partySize: fact(quantity), warmth: fact(warmthSchema),
  excludedDestinations: z.array(z.string()), requiredAmenities: z.array(z.string()),
  preferenceTags: z.array(z.enum(tags)),
  budgetLimits: z.array(z.strictObject({ id: z.string().min(1), amountMinor: amount,
    currency: z.string().nullable(), scope: z.enum(['total', 'flights', 'hotel']),
    basis: z.enum(['trip', 'person', 'room_night']), strength: z.enum(['hard', 'warning']),
    excluded: z.array(z.enum(['flights', 'hotel', 'food_activities'])) })),
  flightsAlreadyBooked: z.boolean(), childAges: z.array(z.number().int().min(0).max(17)),
});

export const citySchema = z.strictObject({ id: z.string(), name: z.string(), country: z.string(),
  region: z.string(), tags: z.array(z.enum(tags)), climateByMonth: z.record(z.string(),
    z.strictObject({ warmth: warmthSchema, source: z.enum(['sample', 'mock']) })) });
export const flightSchema = z.strictObject({ id: z.string(), origin: z.string(), destinationId: z.string(),
  routeScope: z.enum(['one_way', 'return']), perTraveler: moneySchema, source: z.enum(['sample', 'mock']), caveats: z.array(z.string()) });
export const hotelSchema = z.strictObject({ id: z.string(), destinationId: z.string(), name: z.string(),
  nightlyPerRoom: moneySchema, capacityPerRoom: quantity, amenities: z.array(z.string()),
  source: z.enum(['sample', 'mock']), caveats: z.array(z.string()) });
export const selectionSchema = z.strictObject({ destinationId: z.string(), flightQuoteId: z.string().nullable(),
  hotelQuoteId: z.string().nullable(), rationale: z.string(), caveats: z.array(z.string()) });
export const extractionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('constraints'), request: requestSchema, caveats: z.array(z.string()) }),
  z.strictObject({ kind: z.literal('clarification'), questions: z.array(z.string().min(1)).min(1), caveats: z.array(z.string()) }),
]);
export const discoverySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('candidates'), request: requestSchema,
    candidates: z.array(selectionSchema).max(6), caveats: z.array(z.string()) }),
  z.strictObject({ kind: z.literal('clarification'), questions: z.array(z.string().min(1)).min(1), caveats: z.array(z.string()) }),
]);

export type City = z.infer<typeof citySchema>;
export type FlightQuote = z.infer<typeof flightSchema>;
export type HotelQuote = z.infer<typeof hotelSchema>;
export type NormalizedRequest = z.infer<typeof requestSchema>;
export type ExtractionOutput = z.infer<typeof extractionSchema>;
export type DiscoveryOutput = z.infer<typeof discoverySchema>;
export type ToolResult<Item> = { items: Item[]; caveats: string[] };
export type ErrorCode = 'configuration_error' | 'provider_error' | 'tool_error' |
  'validation_error' | 'execution_limit' | 'model_timeout' | 'timeout';

export const traceSchema = z.strictObject({ requestId: z.string(), sequence: z.number().int(), elapsedMs: z.number(),
  stage: z.enum(['discovery', 'ranking', 'orchestrator']),
  type: z.enum(['request_start', 'model_start', 'model_end', 'constraints', 'tool_start', 'tool_end', 'discovery', 'budget', 'ranking', 'result', 'error']),
  data: z.record(z.string(), z.unknown()) });
export type TraceEvent = z.infer<typeof traceSchema>;
export const resolvedCandidateSchema = z.strictObject({ city: citySchema, flight: flightSchema.nullable(),
  hotel: hotelSchema.nullable(), rationale: z.string(), caveats: z.array(z.string()), evidenceIds: z.array(z.string()) });
export const discoveryResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('discovery'), summary: z.string(), request: requestSchema,
    candidates: z.array(resolvedCandidateSchema).max(6), caveats: z.array(z.string()), trace: z.array(traceSchema) }),
  z.strictObject({ kind: z.literal('clarification'), summary: z.string(), questions: z.array(z.string()),
    caveats: z.array(z.string()), trace: z.array(traceSchema) }),
  z.strictObject({ kind: z.literal('error'), code: z.enum(['configuration_error', 'provider_error', 'tool_error',
    'validation_error', 'execution_limit', 'model_timeout', 'timeout']), summary: z.string(), trace: z.array(traceSchema) }),
]);
export type DiscoveryResult = z.infer<typeof discoveryResultSchema>;

export const budgetComponentSchema = z.strictObject({
  category: z.enum(['flights', 'hotel', 'food_activities']), money: moneySchema.nullable(),
  source: z.enum(['sample', 'mock', 'allowance', 'unknown']), evidenceIds: z.array(z.string()), note: z.string(),
});
export const budgetComparisonSchema = z.strictObject({ limitId: z.string(), compared: moneySchema.nullable(),
  status: z.enum(['within', 'over', 'unknown']), reason: z.string() });
export const candidateBudgetSchema = z.strictObject({ components: z.array(budgetComponentSchema),
  subtotals: z.array(moneySchema), total: moneySchema.nullable(), comparisons: z.array(budgetComparisonSchema),
  rooms: quantity.nullable(), nights: quantity, caveats: z.array(z.string()) });
export const pricedCandidateSchema = resolvedCandidateSchema.extend({ budget: candidateBudgetSchema });
export const rankingSchema = z.strictObject({ options: z.array(z.strictObject({
  destinationId: z.string().min(1), rationale: z.string().min(1), tradeoffs: z.array(z.string()),
})).min(1).max(3) });
export const rankedOptionSchema = z.strictObject({ rank: quantity, destinationId: z.string(),
  destinationName: z.string(), rationale: z.string(), tradeoffs: z.array(z.string()),
  hotelName: z.string().nullable(), preferences: z.strictObject({ matched: z.array(z.string()), unverified: z.array(z.string()) }),
  budget: candidateBudgetSchema, caveats: z.array(z.string()), evidenceIds: z.array(z.string()) });
export const tripResultSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('suggestion'), summary: z.string(), request: requestSchema,
    options: z.array(rankedOptionSchema).min(1).max(3), caveats: z.array(z.string()), trace: z.array(traceSchema) }),
  discoveryResultSchema.options[1], discoveryResultSchema.options[2],
]);
export type Money = z.infer<typeof moneySchema>;
export type ResolvedCandidate = z.infer<typeof resolvedCandidateSchema>;
export type CandidateBudget = z.infer<typeof candidateBudgetSchema>;
export type PricedCandidate = z.infer<typeof pricedCandidateSchema>;
export type RankingOutput = z.infer<typeof rankingSchema>;
export type TripResult = z.infer<typeof tripResultSchema>;

export class AgentError extends Error {
  constructor(public readonly code: ErrorCode) { super(code); }
}
export function errorSummary(code: ErrorCode): string {
  return ({ configuration_error: 'Configure OPENROUTER_API_KEY and OPENROUTER_MODEL.',
    provider_error: 'The model provider could not complete the request.',
    tool_error: 'A tool call was invalid or failed.', validation_error: 'The model returned invalid or ungrounded data.',
    execution_limit: 'The discovery call allowance was exhausted.', model_timeout: 'A model call exceeded its time limit.',
    timeout: 'The trip request exceeded the 60-second limit.' })[code];
}