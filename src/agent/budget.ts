import { AgentError, candidateBudgetSchema, moneySchema, type CandidateBudget, type Money,
  type NormalizedRequest, type PricedCandidate, type ResolvedCandidate } from '../domain/contracts.js';

type Limit = NormalizedRequest['budgetLimits'][number];

function scale(money: Money | null, count: number | null): Money | null {
  return money && count !== null
    ? moneySchema.parse({ ...money, amountMinor: money.amountMinor * count }) : null;
}

function sum(values: (Money | null)[]): Money | null {
  if (!values.length) return null;
  const first = values[0];
  if (!first || values.some(value => !value || value.currency !== first.currency)) return null;
  return moneySchema.parse({ amountMinor: values.reduce((total, value) => total + value!.amountMinor, 0), currency: first.currency });
}

export function validateBudgetLimits(request: NormalizedRequest): void {
  const ids = new Set<string>();
  for (const limit of request.budgetLimits) {
    if (ids.has(limit.id) || (limit.basis === 'room_night' && limit.scope !== 'hotel') ||
      (limit.basis === 'person' && limit.scope === 'hotel')) throw new AgentError('validation_error');
    ids.add(limit.id);
  }
}

function allowance(request: NormalizedRequest): Money | null {
  const totals = request.budgetLimits.filter(limit => limit.scope === 'total');
  const first = totals[0];
  if (!first || (first.currency !== 'USD' && first.currency !== 'EUR') || totals.some(limit =>
    limit.currency !== first.currency || [...limit.excluded].sort().join(',') !== [...first.excluded].sort().join(','))) return null;
  const chosen = totals.some(limit => limit.strength === 'hard') ? totals.filter(limit => limit.strength === 'hard') : totals;
  const amounts = chosen.map(limit => limit.basis === 'person'
    ? request.partySize.value === null ? null : limit.amountMinor * request.partySize.value : limit.amountMinor);
  if (amounts.some(value => value === null || !Number.isSafeInteger(value))) return null;
  return moneySchema.parse({ amountMinor: Math.round(Math.min(...amounts as number[]) * 0.2), currency: first.currency });
}

export function priceCandidate(request: NormalizedRequest, candidate: ResolvedCandidate): PricedCandidate {
  validateBudgetLimits(request);
  const party = request.partySize.value;
  const nights = request.nights.value;
  if (nights === null) throw new AgentError('validation_error');
  const rooms = party !== null && candidate.hotel ? Math.ceil(party / candidate.hotel.capacityPerRoom) : null;
  const flight = scale(candidate.flight?.perTraveler ?? null, party);
  const hotel = scale(candidate.hotel?.nightlyPerRoom ?? null, rooms === null ? null : rooms * nights);
  const food = allowance(request);
  const caveats = [...candidate.caveats, 'Estimates exclude unmodeled taxes, fees, transfers, and availability checks.'];
  if (request.childAges.length) caveats.push('Flight estimates do not model child discounts.');
  if (!food) caveats.push('Food/activity allowance unknown: no compatible stated total-budget basis.');
  if (request.flightsAlreadyBooked) caveats.push('Already-booked inbound flight is excluded; onward transport remains unquoted.');
  const components: CandidateBudget['components'] = [
    { category: 'flights', money: flight, source: flight ? 'sample' : 'unknown',
      evidenceIds: candidate.flight ? [candidate.flight.id] : [],
      note: candidate.flight ? `${candidate.flight.routeScope} fare per traveler times party size.` :
        request.flightsAlreadyBooked ? 'Existing inbound flight excluded; onward transport unquoted.' : 'No supported flight quote or complete party size.' },
    { category: 'hotel', money: hotel, source: hotel ? 'sample' : 'unknown',
      evidenceIds: candidate.hotel ? [candidate.hotel.id] : [],
      note: `${rooms ?? 'Unknown'} rooms times ${nights} nights; rooms use ceiling(party/capacity).` },
    { category: 'food_activities', money: food, source: food ? 'allowance' : 'unknown', evidenceIds: [],
      note: '20% of the applicable stated total budget, rounded to minor units; not a tool price.' },
  ];
  const compare = (limit: Limit): CandidateBudget['comparisons'][number] => {
    let compared: Money | null = null;
    if (limit.scope === 'flights') compared = limit.basis === 'person' ? candidate.flight?.perTraveler ?? null : flight;
    if (limit.scope === 'hotel') compared = limit.basis === 'room_night' ? candidate.hotel?.nightlyPerRoom ?? null : hotel;
    if (limit.scope === 'total') {
      compared = sum(components.filter(component => !limit.excluded.includes(component.category)).map(component => component.money));
      if (request.flightsAlreadyBooked && !limit.excluded.includes('flights')) compared = null;
    }
    const cap = limit.scope === 'total' && limit.basis === 'person'
      ? party === null ? null : limit.amountMinor * party : limit.amountMinor;
    if (!compared || compared.currency !== limit.currency || cap === null || !Number.isSafeInteger(cap)) {
      return { limitId: limit.id, compared: null, status: 'unknown', reason: 'Required costs, party count, onward transport, or compatible currency are unknown; no conversion.' };
    }
    return { limitId: limit.id, compared, status: compared.amountMinor <= cap ? 'within' : 'over',
      reason: `${limit.scope}/${limit.basis}: ${limit.strength === 'warning' ? 'flexible warning threshold' : 'hard cap'}; comparison currency ${compared.currency}${limit.basis === 'person' && limit.scope === 'total' ? ', normalized to whole party' : ''}.` };
  };
  const currencies = [...new Set(components.flatMap(component => component.money ? [component.money.currency] : []))];
  const budget = candidateBudgetSchema.parse({ components,
    subtotals: currencies.map(currency => sum(components.filter(component => component.money?.currency === currency).map(component => component.money))!),
    total: sum(components.map(component => component.money)), comparisons: request.budgetLimits.map(compare),
    rooms, nights, caveats: [...new Set(caveats)] });
  return { ...candidate, budget };
}

export function affordabilityTier(request: NormalizedRequest, candidate: PricedCandidate): number {
  const hard = new Set(request.budgetLimits.filter(limit => limit.strength === 'hard').map(limit => limit.id));
  const checks = candidate.budget.comparisons.filter(check => hard.has(check.limitId));
  return checks.some(check => check.status === 'over') ? 2 : checks.some(check => check.status === 'unknown') ? 1 : 0;
}