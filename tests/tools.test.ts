import { expect, it } from 'vitest';
import { searchDestinations } from '../src/tools/destinations.js';
import { estimateFlights } from '../src/tools/flights.js';
import { searchAccommodations } from '../src/tools/accommodations.js';
import { dispatchTool } from '../src/tools/index.js';

const query = { destination: null, region: null, excludedDestinations: [],
  month: null, season: null, warmth: null, preferenceTags: [] } as const;

it('returns six distinct cities for broad discovery', () => {
  const result = searchDestinations({ ...query, excludedDestinations: [], preferenceTags: [] });
  expect(result.items).toHaveLength(6);
  expect(new Set(result.items.map(city => city.id)).size).toBe(6);
});

it('enforces Europe and exclusions together', () => {
  const result = searchDestinations({ ...query, region: 'Europe',
    excludedDestinations: ['Lisbon'], preferenceTags: [] });
  expect(result.items.length).toBeGreaterThan(0);
  expect(result.items.every(city => city.region === 'Europe')).toBe(true);
  expect(result.items.map(city => city.id)).not.toContain('lisbon');
});

it('retains Tokyo rather than padding with unrelated cities', () => {
  const result = searchDestinations({ ...query, destination: 'Tokyo',
    excludedDestinations: [], preferenceTags: [] });
  expect(result.items.map(city => city.id)).toEqual(['tokyo']);
});

it('uses December climate evidence rather than a year-round warm tag', () => {
  const result = searchDestinations({ ...query, month: 12, warmth: 'warm',
    excludedDestinations: [], preferenceTags: [] });
  expect(result.items.map(city => city.id)).toEqual(['cancun', 'san-juan']);
  expect(result.items.every(city => city.climateByMonth['12']?.warmth === 'warm')).toBe(true);
});

it('does not claim warm weather when the month is unknown', () => {
  const result = searchDestinations({ ...query, warmth: 'warm',
    excludedDestinations: [], preferenceTags: [] });
  expect(result.caveats.join(' ')).toMatch(/unverified|unknown/i);
});

it('returns unknown route coverage instead of inventing a flight', () => {
  const result = estimateFlights({ origin: 'UNKNOWN', destinationId: 'tokyo',
    partySize: 2, month: 11, season: null });
  expect(result.items).toEqual([]);
  expect(result.caveats.join(' ')).toMatch(/coverage/i);
});

it('keeps mock flight prices per traveler and maps only supported origin aliases', () => {
  const result = estimateFlights({ origin: 'JFK', destinationId: 'lisbon',
    partySize: 2, month: null, season: null });
  expect(result.items[0]).toMatchObject({ origin: 'JFK', destinationId: 'lisbon',
    perTraveler: { amountMinor: 45000, currency: 'USD' }, source: 'sample' });
});

it('returns a family pool hotel with capacity metadata', () => {
  const result = searchAccommodations({ destinationId: 'cancun', partySize: 4,
    month: 3, season: null, nightlyCap: null, requiredAmenities: ['pool'] });
  expect(result.items[0]).toMatchObject({ capacityPerRoom: 4, amenities: ['pool'], source: 'sample' });
});

it('filters same-currency nightly caps but flags cross-currency comparisons', () => {
  const base = { destinationId: 'lisbon', partySize: 2, month: null,
    season: null, requiredAmenities: [] };
  expect(searchAccommodations({ ...base,
    nightlyCap: { amountMinor: 1000, currency: 'USD' } }).items).toEqual([]);
  const different = searchAccommodations({ ...base,
    nightlyCap: { amountMinor: 1000, currency: 'EUR' } });
  expect(different.items).toHaveLength(1);
  expect(different.caveats.join(' ')).toMatch(/currency|compar/i);
});

it('rejects an unknown tool and invalid arguments at dispatch', () => {
  expect(() => dispatchTool('delete_files', {})).toThrow();
  expect(() => dispatchTool('search_destinations', { ...query, month: 13 })).toThrow();
});