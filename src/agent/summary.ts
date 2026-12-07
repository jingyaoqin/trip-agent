import { AgentError, tripResultSchema, type Money, type NormalizedRequest, type PricedCandidate,
  type RankingOutput, type TraceEvent, type TripResult } from '../domain/contracts.js';
import { affordabilityTier } from './budget.js';
import { matchPreferences } from './preferences.js';

function display(money: Money): string {
  return `${money.currency} ${(money.amountMinor / 100).toFixed(2)}`;
}

export function assembleResult(request: NormalizedRequest, candidates: PricedCandidate[],
  ranking: RankingOutput, caveats: string[], trace: TraceEvent[]): TripResult {
  const expectedCount = Math.min(3, candidates.length);
  const seen = new Set<string>();
  const expectedTiers = candidates.map(candidate => affordabilityTier(request, candidate)).sort().slice(0, expectedCount);
  if (ranking.options.length !== expectedCount) throw new AgentError('validation_error');
  const options = ranking.options.map((selection, index) => {
    const candidate = candidates.find(item => item.city.id === selection.destinationId);
    if (!candidate || seen.has(selection.destinationId) || affordabilityTier(request, candidate) !== expectedTiers[index]) {
      throw new AgentError('validation_error');
    }
    seen.add(selection.destinationId);
    const preferences = matchPreferences(request.preferenceTags, [...candidate.city.tags, ...(candidate.hotel?.amenities ?? [])]);
    return { rank: index + 1, destinationId: candidate.city.id, destinationName: candidate.city.name,
      hotelName: candidate.hotel?.name ?? null, preferences,
      rationale: selection.rationale, tradeoffs: selection.tradeoffs, budget: candidate.budget,
      caveats: [...candidate.budget.caveats, ...(preferences.unverified.length
        ? [`Preferences not verified by available evidence: ${preferences.unverified.join(', ')}.`] : [])], evidenceIds: candidate.evidenceIds };
  });
  const descriptions = options.map(option => {
    const costs = option.budget.total ? `all-in estimate ${display(option.budget.total)}`
      : `total unknown; known subtotals ${option.budget.subtotals.map(display).join(', ') || 'none'}`;
    const comparisons = option.budget.comparisons.map(check => {
      const limit = request.budgetLimits.find(item => item.id === check.limitId)!;
      return `${limit.scope}/${limit.basis} ${limit.strength === 'hard' ? 'cap' : 'warning'}: ${check.status}`;
    }).join('; ') || 'no stated budget; affordability unverified';
    return `${option.rank}. ${option.destinationName}: ${costs}; ${comparisons}`;
  });
  const assumptions = [request.days, request.nights, request.partySize, request.warmth]
    .filter(fact => fact.source === 'default' || fact.source === 'inferred').map(fact => fact.note);
  const summary = `Trip options for ${request.partySize.value ?? 'an unknown number of'} travelers over ${request.days.value} days/${request.nights.value} nights. ${descriptions.join(' | ')}.${assumptions.length ? ' Assumptions: ' + assumptions.join(' ') : ''} Budget labels apply only to stated scope; unknown costs and availability remain unverified.`;
  return tripResultSchema.parse({ kind: 'suggestion', summary, request, options, caveats, trace });
}