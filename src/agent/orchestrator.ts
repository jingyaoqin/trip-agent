import { randomUUID } from 'node:crypto';
import { AgentError, extractionSchema, discoveryResultSchema, rankingSchema, citySchema, flightSchema, hotelSchema,
  errorSummary, type NormalizedRequest, type DiscoveryResult, type DiscoveryOutput, type TraceEvent, type TripResult } from '../domain/contracts.js';
import { createModelClient, type ModelClient, type ModelMessage, type ClientOptions } from '../llm/client.js';
import { buildDiscoveryPrompt } from '../prompts/discovery.js';
import { dispatchTool } from '../tools/index.js';
import { RequestDeadline } from './deadline.js';
import { createTrace } from './trace.js';
import { priceCandidate, affordabilityTier, validateBudgetLimits } from './budget.js';
import { assembleResult } from './summary.js';
import { buildRankingPrompt } from '../prompts/ranking.js';
import { matchPreferences } from './preferences.js';

export type DiscoveryOptions = ClientOptions & { client?: ModelClient; requestId?: string;
  modelTimeoutMs?: 15000 | 20000; onTrace?: (event: TraceEvent) => void };
type EvidenceCall = { id: string; name: string; args: Record<string, unknown>; result: ReturnType<typeof dispatchTool> };

function defaults(input: NormalizedRequest): NormalizedRequest {
  const request = structuredClone(input);
  if (request.days.value === null) request.days = request.nights.value !== null
    ? { value: request.nights.value + 1, source: 'inferred', note: 'Days derived from supplied nights.' }
    : { value: 7, source: 'default', note: 'Assumed a seven-day trip.' };
  if (request.partySize.value === null && !request.childAges.length) {
    request.partySize = { value: 2, source: 'default', note: 'Assumed two travelers.' };
  }
  if (request.nights.value === null) request.nights = { value: Math.max(1, request.days.value! - 1),
    source: 'default', note: 'Assumed hotel nights equal trip days minus one, minimum one.' };
  return request;
}

function resolveCandidates(output: Extract<DiscoveryOutput, { kind: 'candidates' }>, evidence: EvidenceCall[]) {
  const request = defaults(output.request);
  const normalize = (text: string) => text.trim().toLowerCase();
  const ids = new Set<string>();
  const candidates = output.candidates.map(selection => {
    if (ids.has(selection.destinationId)) throw new AgentError('validation_error');
    ids.add(selection.destinationId);
    const lookup = (tool: string, id: string) => {
      const call = evidence.find(event => event.name === tool && event.result.items.some(item => item.id === id));
      if (!call) throw new AgentError('validation_error');
      return { call, item: call.result.items.find(item => item.id === id)! };
    };
    const destination = lookup('search_destinations', selection.destinationId);
    const city = citySchema.parse(destination.item);
    const matches = (name: string) => [city.id, city.name].some(value => normalize(value) === normalize(name));
    if ((request.region.value && normalize(city.region) !== normalize(request.region.value)) ||
      (request.destination.value && !matches(request.destination.value)) || request.excludedDestinations.some(matches)) {
      throw new AgentError('validation_error');
    }
    const caveats = [...selection.caveats, ...destination.call.result.caveats];
    const climate = request.month.value === null ? undefined : city.climateByMonth[String(request.month.value)];
    if (request.warmth.value && climate && climate.warmth !== request.warmth.value) throw new AgentError('validation_error');
    if (request.warmth.value && !climate) caveats.push('Seasonal warmth is unverified for this candidate.');
    const quote = (tool: string, id: string | null) => {
      if (id === null) return null;
      const found = lookup(tool, id);
      if (found.call.args.destinationId !== city.id ||
        (found.call.args.month !== null && found.call.args.month !== request.month.value) ||
        (found.call.args.season !== null && found.call.args.season !== request.season.value)) throw new AgentError('validation_error');
      caveats.push(...found.call.result.caveats);
      return found;
    };
    const flightEvidence = quote('estimate_flights', selection.flightQuoteId);
    const hotelEvidence = quote('search_accommodations', selection.hotelQuoteId);
    const flight = flightEvidence ? flightSchema.parse(flightEvidence.item) : null;
    const hotel = hotelEvidence ? hotelSchema.parse(hotelEvidence.item) : null;
    if (flight && (!request.origin.value || normalize(flight.origin) !== normalize(request.origin.value))) {
      throw new AgentError('validation_error');
    }
    if (hotel && !request.requiredAmenities.every(amenity => hotel.amenities.includes(amenity))) throw new AgentError('validation_error');
    if (!flight) caveats.push('Flight cost is unknown or excluded; no quote was selected.');
    if (!hotel) caveats.push('Accommodation cost is unknown; no hotel quote was selected.');
    return { city, flight, hotel, rationale: selection.rationale, caveats: [...new Set(caveats)],
      evidenceIds: evidence.filter(call => call === destination.call || call.args.destinationId === city.id).map(call => call.id) };
  });
  return { request, candidates };
}

export function discoverTrip(input: string, options: DiscoveryOptions = {}): Promise<DiscoveryResult> {
  return runTrip(input, options, false);
}

export function suggestTrip(input: string, options: DiscoveryOptions = {}): Promise<TripResult> {
  return runTrip(input, options, true);
}

function runTrip(input: string, options: DiscoveryOptions, full: false): Promise<DiscoveryResult>;
function runTrip(input: string, options: DiscoveryOptions, full: true): Promise<TripResult>;
async function runTrip(input: string, options: DiscoveryOptions, full: boolean): Promise<DiscoveryResult | TripResult> {
  const deadline = new RequestDeadline();
  const env = options.env ?? process.env;
  const trace = createTrace(options.requestId ?? randomUUID(), env.OPENROUTER_API_KEY?.trim() ?? '', options.onTrace);
  trace.emit('request_start', 'orchestrator', { input, model: options.client ? 'injected-client' : env.OPENROUTER_MODEL ?? null });
  try {
    if (![15000, 20000].includes(options.modelTimeoutMs ?? 20000)) throw new AgentError('configuration_error');
    if (!input.trim()) return { kind: 'clarification', summary: 'More trip information is needed.',
      questions: ['Where are you leaving from, and what kind of trip do you want?'], caveats: [], trace: trace.events };
    const client = options.client ?? createModelClient(options);
    const messages: ModelMessage[] = [{ role: 'system', content: buildDiscoveryPrompt() }, { role: 'user', content: input }];
    trace.emit('model_start', 'discovery', { round: 1, toolsEnabled: false });
    const reply = await deadline.modelCall(signal => client.complete({ stage: 'discovery', messages }, signal), options.modelTimeoutMs ?? 20000);
    trace.emit('model_end', 'discovery', { round: 1, kind: reply.kind });
    if (reply.kind !== 'final') throw new AgentError('validation_error');
    const output = extractionSchema.parse(reply.value);
    deadline.check();
    if (output.kind === 'clarification') {
      trace.emit('result', 'orchestrator', { kind: 'clarification' });
      return discoveryResultSchema.parse({ ...output, summary: 'More trip information is needed: ' + output.questions.join(' '), trace: trace.events });
    }
    const request = defaults(output.request);
    if (full) validateBudgetLimits(request);
    trace.emit('constraints', 'orchestrator', { extracted: output.request, normalized: request, caveats: output.caveats });
    const evidence: EvidenceCall[] = [];
    let toolCount = 0;
    const runTool = async (name: string, args: Record<string, unknown>) => {
      deadline.check();
      if (++toolCount > 15) throw new AgentError('execution_limit');
      const id = `tool-${toolCount}`;
      trace.emit('tool_start', 'orchestrator', { id, name, arguments: args });
      const result = await dispatchTool(name, args);
      deadline.check();
      evidence.push({ id, name, args, result });
      trace.emit('tool_end', 'orchestrator', { id, name, result });
      return result;
    };
    const destinations = await runTool('search_destinations', {
      destination: request.destination.value, region: request.region.value,
      excludedDestinations: request.excludedDestinations, month: request.month.value,
      season: request.season.value, warmth: request.warmth.value, preferenceTags: request.preferenceTags,
    });
    const cities = citySchema.array().max(6).parse(destinations.items);
    const nightlyLimits = request.budgetLimits.filter(limit => limit.scope === 'hotel' &&
      limit.basis === 'room_night' && limit.strength === 'hard');
    const capCurrency = nightlyLimits[0]?.currency;
    const nightlyCap = nightlyLimits.length && (capCurrency === 'USD' || capCurrency === 'EUR') &&
      nightlyLimits.every(limit => limit.currency === capCurrency)
      ? { amountMinor: Math.min(...nightlyLimits.map(limit => limit.amountMinor)), currency: capCurrency } : null;
    const selections = await Promise.all(cities.map(async city => {
      const timing = { destinationId: city.id, partySize: request.partySize.value,
        month: request.month.value, season: request.season.value };
      const [flights, hotels] = await Promise.all([
        request.origin.value && !request.flightsAlreadyBooked
          ? runTool('estimate_flights', { ...timing, origin: request.origin.value }) : Promise.resolve(null),
        runTool('search_accommodations', { ...timing, nightlyCap, requiredAmenities: request.requiredAmenities }),
      ]);
      const hotelMatches = (item: (typeof hotels.items)[number]) =>
        matchPreferences(request.preferenceTags, hotelSchema.parse(item).amenities).matched.length;
      const hotel = [...hotels.items].sort((first, second) => hotelMatches(second) - hotelMatches(first))[0];
      return { destinationId: city.id, flightQuoteId: flights?.items[0]?.id ?? null,
        hotelQuoteId: hotel?.id ?? null,
        rationale: 'Returned by preference-scored destination search and amenity-aware hotel selection.',
        caveats: [...(flights?.caveats ?? []), ...hotels.caveats] };
    }));
    const resolved = resolveCandidates({ kind: 'candidates', request, candidates: selections, caveats: output.caveats }, evidence);
    const caveats = [...output.caveats, ...destinations.caveats];
    if (nightlyLimits.length && !nightlyCap) caveats.push('Nightly hotel caps have unresolved or incompatible currencies; no cap was applied to search.');
    if (!resolved.candidates.length) {
      trace.emit('result', 'orchestrator', { kind: 'clarification', reason: 'no_destination_coverage' });
      return { kind: 'clarification', summary: 'No supported destination matches; clarification is needed.',
        questions: ['Could you broaden your destination or travel constraints?'], caveats, trace: trace.events };
    }
    trace.emit('discovery', 'orchestrator', { request: resolved.request, candidates: resolved.candidates,
      selectionPolicy: 'Hard filters, then destination tag matches; first flight and highest matching hotel amenities per city. Catalog order breaks ties.' });
    if (full) {
      const candidates = resolved.candidates.map(candidate => priceCandidate(request, candidate));
      trace.emit('budget', 'orchestrator', { candidates });
      deadline.check();
      const context = { input, request, caveats,
        candidates: candidates.map(candidate => ({ ...candidate, affordabilityTier: affordabilityTier(request, candidate),
          preferences: matchPreferences(request.preferenceTags, [...candidate.city.tags, ...(candidate.hotel?.amenities ?? [])]) })),
        evidence: evidence.map(call => ({ id: call.id, name: call.name, arguments: call.args, result: call.result })) };
      trace.emit('model_start', 'ranking', { round: 1, toolsEnabled: false,
        model: options.client ? 'injected-client' : env.OPENROUTER_RANKING_MODEL?.trim() || env.OPENROUTER_MODEL });
      const ranked = await deadline.modelCall(signal => client.complete({ stage: 'ranking', messages: [
        { role: 'system', content: buildRankingPrompt() }, { role: 'user', content: JSON.stringify(context) },
      ] }, signal), options.modelTimeoutMs ?? 20000);
      trace.emit('model_end', 'ranking', { round: 1, kind: ranked.kind });
      if (ranked.kind !== 'final') throw new AgentError('validation_error');
      const ranking = rankingSchema.parse(ranked.value);
      const result = assembleResult(request, candidates, ranking, caveats, trace.events);
      trace.emit('ranking', 'ranking', { options: ranking.options });
      trace.emit('result', 'orchestrator', { kind: 'suggestion' });
      deadline.check();
      return { ...result, trace: trace.events };
    }
    trace.emit('result', 'orchestrator', { kind: 'discovery' });
    deadline.check();
    return discoveryResultSchema.parse({ kind: 'discovery', ...resolved, caveats,
      summary: `Discovered ${resolved.candidates.length} unranked destinations for ${resolved.request.partySize.value ?? 'an unknown number of'} travelers over ${resolved.request.days.value} days. Defaults are disclosed in request notes; missing costs remain unknown.`, trace: trace.events });
  } catch (error) {
    const code = error instanceof AgentError ? error.code : error instanceof Error && error.name === 'ZodError' ? 'validation_error' : 'provider_error';
    trace.emit('error', 'orchestrator', { code });
    return { kind: 'error', code, summary: errorSummary(code), trace: trace.events };
  } finally { trace.seal(); deadline.close(); }
}