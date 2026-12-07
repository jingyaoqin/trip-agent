import { z } from 'zod';
import { flights } from '../data/flights.js';
import type { FlightQuote, ToolResult } from '../domain/contracts.js';

export const flightQuerySchema = z.strictObject({ origin: z.string().min(1), destinationId: z.string().min(1),
  partySize: z.number().int().positive().nullable(), month: z.number().int().min(1).max(12).nullable(), season: z.string().nullable() });
export type FlightQuery = z.infer<typeof flightQuerySchema>;
export function estimateFlights(input: FlightQuery): ToolResult<FlightQuote> {
  const query = flightQuerySchema.parse(input);
  // A city does not imply an airport; only explicitly supported route aliases match.
  const items = flights.filter(quote => quote.origin.toLowerCase() === query.origin.trim().toLowerCase() &&
    quote.destinationId === query.destinationId);
  return { items, caveats: items.length ? ['Estimated reference fares; date availability is unverified.'] : ['No route coverage for this origin and destination.'] };
}