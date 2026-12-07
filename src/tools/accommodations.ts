import { z } from 'zod';
import { accommodations } from '../data/accommodations.js';
import { moneySchema, type HotelQuote, type ToolResult } from '../domain/contracts.js';

export const hotelQuerySchema = z.strictObject({ destinationId: z.string().min(1), partySize: z.number().int().positive().nullable(),
  month: z.number().int().min(1).max(12).nullable(), season: z.string().nullable(), nightlyCap: moneySchema.nullable(), requiredAmenities: z.array(z.string()) });
export type HotelQuery = z.infer<typeof hotelQuerySchema>;
export function searchAccommodations(input: HotelQuery): ToolResult<HotelQuote> {
  const query = hotelQuerySchema.parse(input);
  const items = accommodations.filter(hotel => hotel.destinationId === query.destinationId &&
    query.requiredAmenities.every(amenity => hotel.amenities.includes(amenity)) &&
    (!query.nightlyCap || query.nightlyCap.currency !== hotel.nightlyPerRoom.currency ||
      hotel.nightlyPerRoom.amountMinor <= query.nightlyCap.amountMinor));
  const caveats = ['Estimated nightly room rates; availability is unverified.'];
  if (query.nightlyCap && items.some(hotel => hotel.nightlyPerRoom.currency !== query.nightlyCap?.currency)) {
    caveats.push('Currency mismatch: nightly cap comparability is unknown; no conversion is provided.');
  }
  if (!items.length) caveats.push('No accommodation coverage matches these constraints.');
  return { items, caveats };
}