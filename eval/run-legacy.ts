import { loadEnvFile } from 'node:process';
import { mkdir, writeFile } from 'node:fs/promises';
import { suggestTrip } from '../src/agent/index.js';
import { legacyCases as cases, scoreCase } from './cases.js';

try { loadEnvFile('.env'); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    console.error('Could not load local configuration.');
    process.exit(1);
  }
}
const ids = process.argv.slice(2);
if (ids.some(id => !cases.some(testCase => testCase.id === id))) {
  console.error('Choose case IDs:', cases.map(testCase => testCase.id).join(', '));
  process.exit(1);
}
const selected = ids.length ? cases.filter(testCase => ids.includes(testCase.id)) : cases;
const records: (ReturnType<typeof scoreCase> & {
  id: string; input: string; result: Awaited<ReturnType<typeof suggestTrip>>; elapsedMs: number;
})[] = [];
for (const testCase of selected) {
  const result = await suggestTrip(testCase.input);
  const scores = scoreCase(testCase, result, { preferences: false });
  const elapsedMs = result.trace.at(-1)?.elapsedMs ?? 0;
  records.push({ id: testCase.id, input: testCase.input, result, elapsedMs, ...scores });
  console.log(`${testCase.id}: ${result.kind}; constraints=${scores.constraints?.toFixed(2)}, grounding=${scores.grounding?.toFixed(2)}; ${(elapsedMs / 1000).toFixed(1)}s`);
  for (const check of scores.checks.filter(check => !check.passed)) console.log(`  FAIL ${check.id}: ${check.detail}`);
}
const mean = (key: 'constraints' | 'grounding') => {
  const values = records.map(record => record[key]).filter(value => value !== null);
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
};
const summary = { attempted: records.length, completed: records.filter(record => record.result.kind !== 'error').length,
  errors: records.filter(record => record.result.kind === 'error').length,
  passed: records.filter(record => record.checks.every(check => check.passed)).length,
  constraints: mean('constraints'), grounding: mean('grounding') };
await mkdir('eval-results', { recursive: true });
const json = JSON.stringify({ timestamp: new Date().toISOString(), summary, cases: records }, null, 2);
const secret = process.env.OPENROUTER_API_KEY?.trim();
await writeFile('eval-results/legacy-latest.json', secret ? json.replaceAll(secret, '[REDACTED]') : json);
console.log('Summary:', JSON.stringify(summary));
console.log('Sanitized result/trace report: eval-results/legacy-latest.json');
if (summary.passed !== summary.attempted) process.exitCode = 1;