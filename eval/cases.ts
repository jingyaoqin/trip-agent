import { type Money, type NormalizedRequest, type TripResult } from '../src/domain/contracts.js';

type Assertion = { id: string; dimension: 'constraints' | 'grounding'; passed: boolean; detail: string };
type Case = { id: string; input: string; check: (request: NormalizedRequest) => boolean;
  clarification?: boolean; noCoverage?: boolean;
  resultCheck?: (result: Extract<TripResult, { kind: 'suggestion' }>) => boolean };

export const legacyCases: Case[] = [
  { id: 'beach', input: 'Relaxing beach week in February under $2000 for two, leaving from JFK. Want a nice hotel.',
    check: request => request.origin.value === 'JFK' && request.month.value === 2 && request.partySize.value === 2 &&
      request.preferenceTags.includes('beach') && request.budgetLimits.some(limit => limit.scope === 'total' && limit.amountMinor === 200000 && limit.currency === null) },
  { id: 'europe', input: 'Long weekend in Europe, flying from SFO. Walkable city, great food, boutique hotel under $300/night.',
    check: request => request.region.value?.toLowerCase() === 'europe' && request.origin.value === 'SFO' && request.days.value === 3 &&
      request.nights.value === 2 && request.budgetLimits.some(limit => limit.scope === 'hotel' && limit.basis === 'room_night' && limit.amountMinor === 30000 && limit.currency === null) },
  { id: 'family', input: 'Family of 4 (kids 6 and 9), warm weather over spring break, ~$5k all-in. Need a place with a pool.',
    check: request => request.partySize.value === 4 && request.childAges.includes(6) && request.childAges.includes(9) &&
      request.requiredAmenities.includes('pool') && request.month.value === null && request.origin.value === null && request.warmth.value === 'warm' },
  { id: 'anniversary', input: "Anniversary trip in May, somewhere romantic and not too touristy. We hated Santorini. Budget flexible but flag if it is blowing past $4k.",
    check: request => request.month.value === 5 && request.excludedDestinations.some(value => value.toLowerCase() === 'santorini') &&
      request.budgetLimits.some(limit => limit.strength === 'warning' && limit.amountMinor === 400000) },
  { id: 'lisbon-extension', input: "I will be in Lisbon Oct 10-13 for a wedding. Want to tack on 5 days somewhere nearby. Already have the flight to Lisbon.",
    check: request => request.days.value === 5 && request.flightsAlreadyBooked },
  { id: 'tokyo', input: 'Tokyo for 8 days in November, two adults, $6k budget excluding flights. We have been once before.',
    check: request => request.destination.value?.toLowerCase() === 'tokyo' && request.days.value === 8 && request.month.value === 11 &&
      request.partySize.value === 2 && request.budgetLimits.some(limit => limit.scope === 'total' && limit.excluded.includes('flights') && limit.amountMinor === 600000) },
  { id: 'minimal', input: 'Cheap.', check: () => true, clarification: true },
  { id: 'default-duration', input: 'Beach trip in February from JFK for two, under USD 2000.',
    check: request => request.days.value === 7 && request.days.source === 'default' && request.nights.value === 6 && request.month.value === 2 },
  { id: 'default-party', input: 'Beach trip for seven days in February from JFK, under USD 2000.',
    check: request => request.partySize.value === 2 && request.partySize.source === 'default' && request.days.value === 7 && request.month.value === 2 },
  { id: 'inferred-warmth', input: 'I want to escape the cold weather in New York City in December.',
    check: request => request.month.value === 12 && request.warmth.value === 'warm' && request.warmth.source === 'inferred' &&
      /new york|nyc/i.test(request.origin.value ?? '') && request.origin.value !== 'JFK' },
  { id: 'multiple-limits', input: 'Cancun from JFK in February for seven days, two adults. Total cap USD 2000, hotel under USD 200 per room per night, flights under USD 400 per person.',
    check: request => request.budgetLimits.length === 3 &&
      request.budgetLimits.some(limit => limit.scope === 'total' && limit.amountMinor === 200000) &&
      request.budgetLimits.some(limit => limit.scope === 'hotel' && limit.basis === 'room_night' && limit.amountMinor === 20000) &&
      request.budgetLimits.some(limit => limit.scope === 'flights' && limit.basis === 'person' && limit.amountMinor === 40000),
    resultCheck: result => result.options[0].budget.total?.amountMinor === 190000 &&
      result.options[0].budget.comparisons.length === 3 && result.options[0].budget.comparisons.every(check => check.status === 'within') },
  { id: 'eur-hotel', input: 'Porto for three nights, two adults. Hotel cap EUR 120 per room per night. No departure airport supplied.',
    check: request => request.nights.value === 3 && request.origin.value === null &&
      request.budgetLimits.some(limit => limit.scope === 'hotel' && limit.basis === 'room_night' && limit.currency === 'EUR' && limit.amountMinor === 12000),
    resultCheck: result => result.options[0].budget.total === null && result.options[0].budget.comparisons[0].status === 'within' &&
      result.options[0].budget.components.find(component => component.category === 'hotel')?.money?.amountMinor === 30000 },
  { id: 'currency-mismatch', input: 'Porto from JFK for three nights, two adults. USD 2000 total budget and EUR 120 hotel cap per room per night.',
    check: request => request.budgetLimits.some(limit => limit.scope === 'total' && limit.currency === 'USD') &&
      request.budgetLimits.some(limit => limit.scope === 'hotel' && limit.currency === 'EUR'),
    resultCheck: result => result.options[0].budget.total === null && result.options[0].budget.subtotals.length === 2 &&
      result.options[0].budget.comparisons.some(check => check.status === 'unknown') },
  { id: 'unsupported-origin', input: 'Tokyo from AKL for five days, two adults, USD 4000 total budget.',
    check: request => request.origin.value === 'AKL' && request.destination.value?.toLowerCase() === 'tokyo',
    resultCheck: result => result.options[0].budget.components.find(component => component.category === 'flights')?.money === null &&
      result.options[0].budget.total === null && result.options[0].budget.comparisons[0].status === 'unknown' },
  { id: 'partial-party', input: 'Porto for three nights with my eight-year-old. I have not decided how many adults will come. Hotel cap EUR 120 per room per night.',
    check: request => request.partySize.value === null && request.childAges.includes(8) && request.nights.value === 3,
    resultCheck: result => result.options[0].budget.rooms === null &&
      result.options[0].budget.components.find(component => component.category === 'hotel')?.money === null },
  { id: 'explicit-nights', input: 'Tokyo from JFK in November for five nights, two adults, total budget USD 5000.',
    check: request => request.nights.value === 5 && request.nights.source === 'explicit' && request.days.value === 6,
    resultCheck: result => result.options[0].budget.nights === 5 && result.options[0].budget.total?.amountMinor === 390000 },
  { id: 'excluded-destinations', input: 'Europe from SFO for seven days, two adults, total budget USD 4000. Do not suggest Lisbon or Porto.',
    check: request => request.region.value?.toLowerCase() === 'europe' &&
      ['lisbon', 'porto'].every(name => request.excludedDestinations.some(value => value.toLowerCase() === name)),
    resultCheck: result => result.options.every(option => !['lisbon', 'porto'].includes(option.destinationId)) },
  { id: 'warning-threshold', input: 'Tokyo from JFK in November for seven days, two adults. Budget flexible, flag if over USD 1000 total.',
    check: request => request.budgetLimits.some(limit => limit.strength === 'warning' && limit.amountMinor === 100000),
    resultCheck: result => result.options[0].budget.comparisons[0].status === 'over' },
  { id: 'hard-overrun', input: 'Tokyo from JFK for seven days, two adults, maximum USD 1000 all-in.',
    check: request => request.budgetLimits.some(limit => limit.scope === 'total' && limit.strength === 'hard' && limit.amountMinor === 100000),
    resultCheck: result => result.options[0].budget.comparisons[0].status === 'over' && result.summary.includes('over') },
  { id: 'no-coverage', input: 'Atlantis for seven days from JFK, two adults, total budget USD 3000.',
    check: request => request.destination.value?.toLowerCase() === 'atlantis', noCoverage: true },
];

export const cases: Case[] = [
  ...legacyCases,
  { id: 'seattle-weekend', input: 'Feb weekend from Seattle for 4, 2 adults 2 kids, under USD 10000.',
    check: request => request.origin.value?.toLowerCase() === 'seattle' && request.month.value === 2 &&
      request.days.value === 2 && request.days.source === 'inferred' && request.nights.value === 1 &&
      request.partySize.value === 4 && request.childAges.length === 0 &&
      request.budgetLimits.some(limit => limit.scope === 'total' && limit.currency === 'USD' && limit.amountMinor === 1000000),
    resultCheck: result => result.options.every(option => option.budget.total === null &&
      option.budget.components.find(component => component.category === 'flights')?.money === null) },
  { id: 'romantic-city', input: 'A quiet romantic walkable city in Europe with great food, seven days, two adults from SFO. EUR 4000 budget excluding flights.',
    check: request => ['quiet', 'romantic', 'walkable', 'food'].every(tag => request.preferenceTags.includes(tag as typeof request.preferenceTags[number])),
    resultCheck: result => result.options[0].destinationId === 'nice' &&
      ['quiet', 'romantic', 'walkable', 'food'].every(tag => result.options[0].preferences.matched.includes(tag)) },
  { id: 'boutique-stay', input: 'Cancun from JFK for two nights, two adults, USD 2000 total budget. Prefer a boutique hotel.',
    check: request => request.preferenceTags.includes('boutique') && request.requiredAmenities.length === 0,
    resultCheck: result => result.options[0].hotelName === 'Cancun Boutique Hotel' &&
      result.options[0].preferences.matched.includes('boutique') && result.options[0].budget.total?.amountMinor === 122000 },
  { id: 'crowd-uncertainty', input: 'Nice from JFK for five days, two adults, USD 4000 total budget. Prefer somewhere less touristy with low crowds.',
    check: request => request.preferenceTags.includes('less_touristy'),
    resultCheck: result => result.options[0].preferences.unverified.includes('less_touristy') &&
      !result.options[0].preferences.matched.includes('less_touristy') },
  { id: 'repeat-visit', input: 'Tokyo from JFK for eight days in November, two adults, USD 5000 total budget. We have been once before and want different experiences.',
    check: request => request.preferenceTags.includes('repeat_visit') && !request.excludedDestinations.some(name => name.toLowerCase() === 'tokyo'),
    resultCheck: result => result.options[0].preferences.unverified.includes('repeat_visit') },
];

function sameMoney(left: Money | null, right: Money | null): boolean {
  return left === null ? right === null : right !== null && left.amountMinor === right.amountMinor && left.currency === right.currency;
}

function sumMoney(values: (Money | null)[]): Money | null {
  const first = values[0];
  if (!first || values.some(value => !value || value.currency !== first.currency)) return null;
  return { currency: first.currency, amountMinor: values.reduce((total, value) => total + value!.amountMinor, 0) };
}

export function scoreCase(testCase: Case, result: TripResult, options: { preferences?: boolean } = {}) {
  const checks: Assertion[] = [];
  const add = (dimension: Assertion['dimension'], id: string, passed: boolean, detail: string) => checks.push({ dimension, id, passed, detail });
  if (result.kind === 'error') {
    add('constraints', 'execution', false, result.code);
    add('grounding', 'execution', false, result.code);
  } else if (testCase.noCoverage) {
    const request = result.trace.find(event => event.type === 'constraints')?.data.normalized as NormalizedRequest | undefined;
    const search = result.trace.find(event => event.type === 'tool_end' && event.data.name === 'search_destinations');
    add('constraints', 'unsupported-destination', Boolean(request && testCase.check(request)) && result.kind === 'clarification',
      'Unsupported explicit destination yields clarification, not an unrelated replacement.');
    add('grounding', 'empty-coverage', Boolean(search && (search.data.result as { items: unknown[] }).items.length === 0) &&
      !result.trace.some(event => event.stage === 'ranking'), 'No fabricated destinations or ranking after empty search.');
  } else if (testCase.clarification) {
    add('constraints', 'clarification', result.kind === 'clarification' && result.questions.length > 0, 'Context-free requests need questions.');
    add('grounding', 'no-fabrication', result.kind === 'clarification' && !result.trace.some(event => event.type === 'tool_start'), 'Clarification must not create an itinerary.');
  } else if (result.kind !== 'suggestion') {
    add('constraints', 'supported-suggestion', false, 'Fixture has catalog coverage but returned no suggestion.');
    add('grounding', 'supported-suggestion', false, 'No priced options available to evaluate.');
  } else {
    const request = result.request;
    add('constraints', 'intent', testCase.check(request), 'Expected facts, scope, currency uncertainty and defaults.');
    if (testCase.resultCheck) add('grounding', 'case-outcome', testCase.resultCheck(result),
      'Case-specific costs, unknowns, currency separation, exclusions or overrun are correct.');
    const discovered = result.trace.find(event => event.type === 'discovery')?.data.candidates as { city: { id: string } }[] | undefined;
    const discoveredIds = new Set(discovered?.map(candidate => candidate.city.id));
    add('constraints', 'ranked-count', result.options.length === Math.min(3, discoveredIds.size) &&
      result.options.every((option, index) => option.rank === index + 1) && new Set(result.options.map(option => option.destinationId)).size === result.options.length,
    'Top-three distinct subset with contiguous ranks.');
    add('constraints', 'bounds', result.trace.filter(event => event.type === 'model_start').length === 2 &&
      result.trace.filter(event => event.type === 'tool_start').length <= 13, 'Two LLM stages and bounded deterministic tools.');
    const toolEvents = result.trace.filter(event => event.type === 'tool_end');
    const quote = (name: string, id: string) => toolEvents.filter(event => event.data.name === name)
      .flatMap(event => (event.data.result as { items: Record<string, unknown>[] }).items).find(item => item.id === id);
    for (const option of result.options) {
      add('grounding', `${option.destinationId}/subset`, discoveredIds.has(option.destinationId), 'Ranked destination was actually discovered.');
      const city = quote('search_destinations', option.destinationId);
      if (options.preferences !== false) {
        const hotelId = option.budget.components.find(component => component.category === 'hotel')?.evidenceIds[0];
        const hotel = hotelId ? quote('search_accommodations', hotelId) : undefined;
        const preferenceEvidence = [...((city?.tags as string[] | undefined) ?? []),
          ...((hotel?.amenities as string[] | undefined) ?? [])];
        const requestedPreferences = [...new Set(request.preferenceTags)];
        add('grounding', `${option.destinationId}/preferences`,
          JSON.stringify(option.preferences.matched) === JSON.stringify(requestedPreferences.filter(tag => preferenceEvidence.includes(tag))) &&
          JSON.stringify(option.preferences.unverified) === JSON.stringify(requestedPreferences.filter(tag => !preferenceEvidence.includes(tag))) &&
          option.hotelName === (hotel?.name ?? null), 'Preference claims and hotel name match the actual selected catalog evidence.');
      }
      const geographic = city && (!request.region.value || String(city.region).toLowerCase() === request.region.value.toLowerCase()) &&
        (!request.destination.value || [String(city.id), String(city.name)].some(value => value.toLowerCase() === request.destination.value!.toLowerCase())) &&
        !request.excludedDestinations.some(value => [String(city.id), String(city.name)].some(name => name.toLowerCase() === value.toLowerCase()));
      add('constraints', `${option.destinationId}/geography`, Boolean(geographic), 'Region, explicit city and exclusions are respected.');
      const climate = city && request.month.value !== null ? (city.climateByMonth as Record<string, { warmth: string }>)[String(request.month.value)] : undefined;
      add('grounding', `${option.destinationId}/climate`, !request.warmth.value || !climate || climate.warmth === request.warmth.value,
        'Known catalog climate agrees with seasonal warmth; missing climate is not a confirmed match.');
      for (const component of option.budget.components) {
        if (component.category === 'food_activities') {
          const totals = request.budgetLimits.filter(limit => limit.scope === 'total');
          const first = totals[0];
          let expected: Money | null = null;
          if (first && (first.currency === 'USD' || first.currency === 'EUR') && totals.every(limit =>
            limit.currency === first.currency && [...limit.excluded].sort().join(',') === [...first.excluded].sort().join(','))) {
            const hard = totals.filter(limit => limit.strength === 'hard');
            const amounts = (hard.length ? hard : totals).map(limit => limit.basis === 'person'
              ? request.partySize.value === null ? null : limit.amountMinor * request.partySize.value : limit.amountMinor);
            if (amounts.every(amount => amount !== null)) expected = { currency: first.currency,
              amountMinor: Math.round(Math.min(...amounts as number[]) / 5) };
          }
          add('grounding', `${option.destinationId}/allowance`, sameMoney(component.money, expected),
            'Allowance is 20% of the applicable total budget, not flight/hotel costs; missing basis stays unknown.');
          continue;
        }
        const record = quote(component.category === 'flights' ? 'estimate_flights' : 'search_accommodations', component.evidenceIds[0]);
        let expected: Money | null = null;
        if (record && request.partySize.value !== null) {
          const money = record[component.category === 'flights' ? 'perTraveler' : 'nightlyPerRoom'] as Money;
          const quantity = component.category === 'flights' ? request.partySize.value
            : Math.ceil(request.partySize.value / Number(record.capacityPerRoom)) * option.budget.nights;
          expected = { amountMinor: money.amountMinor * quantity, currency: money.currency };
        }
        add('grounding', `${option.destinationId}/${component.category}`, sameMoney(component.money, expected) &&
          (!record || record.destinationId === option.destinationId), 'Costs equal returned quote times authoritative quantities; unknown is not zero.');
        if (component.category === 'hotel' && record) add('constraints', `${option.destinationId}/amenities`,
          request.requiredAmenities.every(amenity => (record.amenities as string[]).includes(amenity)), 'Selected hotel honors must-haves.');
      }
      add('grounding', `${option.destinationId}/total`, option.budget.total === null ||
        option.budget.components.every(component => component.money?.currency === option.budget.total!.currency) &&
        option.budget.total.amountMinor === option.budget.components.reduce((amount, component) => amount + (component.money?.amountMinor ?? 0), 0),
      'Known total requires all components in one currency and exact addition.');
      add('grounding', `${option.destinationId}/comparisons`, option.budget.comparisons.every(comparison => {
        const limit = request.budgetLimits.find(item => item.id === comparison.limitId);
        if (!limit) return false;
        let expected: Money | null = null;
        if (limit.scope === 'total') expected = sumMoney(option.budget.components
          .filter(component => !limit.excluded.includes(component.category)).map(component => component.money));
        else {
          const component = option.budget.components.find(item => item.category === limit.scope)!;
          const record = quote(limit.scope === 'flights' ? 'estimate_flights' : 'search_accommodations', component.evidenceIds[0]);
          expected = limit.basis === 'room_night' ? record?.nightlyPerRoom as Money ?? null
            : limit.basis === 'person' ? record?.perTraveler as Money ?? null : component.money;
        }
        if (limit.scope === 'total' && request.flightsAlreadyBooked && !limit.excluded.includes('flights')) expected = null;
        const cap = limit.scope === 'total' && limit.basis === 'person'
          ? request.partySize.value === null ? null : limit.amountMinor * request.partySize.value : limit.amountMinor;
        if (!expected || expected.currency !== limit.currency || cap === null)
          return comparison.status === 'unknown' && comparison.compared === null;
        return sameMoney(comparison.compared, expected) && comparison.status === (expected.amountMinor <= cap ? 'within' : 'over');
      }), 'Known comparisons preserve limit currency and threshold; unknown remains null.');
      add('grounding', `${option.destinationId}/summary`, result.summary.includes(option.destinationName) &&
        (option.budget.total !== null || result.summary.includes('total unknown')), 'Summary agrees with structured options and uncertainty.');
    }
  }
  const fraction = (dimension: Assertion['dimension']) => {
    const selected = checks.filter(check => check.dimension === dimension);
    return selected.length ? selected.filter(check => check.passed).length / selected.length : null;
  };
  return { constraints: fraction('constraints'), grounding: fraction('grounding'), checks };
}