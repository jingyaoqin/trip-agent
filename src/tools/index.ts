import { zodFunction } from 'openai/helpers/zod';
import { AgentError } from '../domain/contracts.js';
import { destinationQuerySchema, searchDestinations } from './destinations.js';
import { flightQuerySchema, estimateFlights } from './flights.js';
import { hotelQuerySchema, searchAccommodations } from './accommodations.js';

export const toolDefinitions = [
  zodFunction({ name: 'search_destinations', description: 'Find up to six catalog cities within geography, exclusions, and seasonal climate constraints.', parameters: destinationQuerySchema }),
  zodFunction({ name: 'estimate_flights', description: 'Get estimated per-traveler fares for a supported origin and destination. Unknown routes return no coverage.', parameters: flightQuerySchema }),
  zodFunction({ name: 'search_accommodations', description: 'Get estimated nightly room quotes and essential amenities. No whole-trip costs.', parameters: hotelQuerySchema }),
];

export function dispatchTool(name: string, argumentsValue: unknown) {
  try {
    switch (name) {
      case 'search_destinations': return searchDestinations(destinationQuerySchema.parse(argumentsValue));
      case 'estimate_flights': return estimateFlights(flightQuerySchema.parse(argumentsValue));
      case 'search_accommodations': return searchAccommodations(hotelQuerySchema.parse(argumentsValue));
      default: throw new AgentError('tool_error');
    }
  } catch { throw new AgentError('tool_error'); }
}