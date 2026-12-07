import { loadEnvFile } from 'node:process';
import { suggestTrip } from './agent/index.js';
import { errorSummary } from './domain/contracts.js';

let configurationError = false;
try {
  // Shell variables take precedence over the optional local configuration.
  loadEnvFile('.env');
} catch (error) {
  configurationError = (error as NodeJS.ErrnoException).code !== 'ENOENT';
}

const args = process.argv.slice(2);
const debug = process.env.TRIP_DEBUG === '1';
const result = configurationError
  ? { kind: 'error' as const, code: 'configuration_error' as const, summary: errorSummary('configuration_error'), trace: [] }
  : args.length !== 1 || !args[0]?.trim()
  ? { kind: 'error' as const, code: 'validation_error' as const, summary: errorSummary('validation_error'), trace: [] }
  : await suggestTrip(args[0], { onTrace: debug
    ? event => { process.stderr.write(JSON.stringify(event) + '\n'); } : undefined });
process.stdout.write(JSON.stringify(debug ? result : { ...result, trace: undefined }, null, 2) + '\n');
if (result.kind === 'error') {
  process.stderr.write(result.code + '\n');
  process.exitCode = 1;
}