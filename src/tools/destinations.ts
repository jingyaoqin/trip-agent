import { z } from 'zod';
import { cities } from '../data/cities.js';
import { tags, warmthSchema, type City, type ToolResult } from '../domain/contracts.js';

export const destinationQuerySchema = z.strictObject({ destination: z.string().nullable(), region: z.string().nullable(),
  excludedDestinations: z.array(z.string()), month: z.number().int().min(1).max(12).nullable(),
  season: z.string().nullable(), warmth: warmthSchema.nullable(), preferenceTags: z.array(z.enum(tags)) });
export type DestinationQuery = z.infer<typeof destinationQuerySchema>;
export function searchDestinations(input: DestinationQuery): ToolResult<City> {
  const query = destinationQuerySchema.parse(input);
  const normalize = (text: string) => text.trim().toLowerCase();
  const matches = (city: City, text: string) => [city.id, city.name].some(value => normalize(value) === normalize(text));
  const preferenceScore = (city: City) => new Set(query.preferenceTags.filter(tag => city.tags.includes(tag))).size;
  const caveats = ['City and seasonal climate information comes from a reference catalog, not live observations.'];
  const items = cities.filter(city => (!query.destination || matches(city, query.destination)) &&
    (!query.region || normalize(city.region) === normalize(query.region)) &&
    !query.excludedDestinations.some(excluded => matches(city, excluded)) &&
    (!query.warmth || !query.month || !city.climateByMonth[String(query.month)] ||
      city.climateByMonth[String(query.month)]?.warmth === query.warmth))
    .sort((first, second) => preferenceScore(second) - preferenceScore(first)).slice(0, 6);
  if (query.warmth && (!query.month || items.some(city => !city.climateByMonth[String(query.month)]))) {
    caveats.push('Warmth is unverified where month or climate evidence is unknown.');
  }
  if (query.preferenceTags.length) caveats.push('Preferences are matched against catalog tags, not verified subjective experiences.');
  if (!items.length) caveats.push('No destination coverage matches these constraints.');
  return { items, caveats };
}