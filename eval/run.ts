import { loadEnvFile } from 'node:process';
import { mkdir, writeFile } from 'node:fs/promises';
import { suggestTrip } from '../src/agent/index.js';
import { cases, scoreCase } from './cases.js';
import { DEFAULT_JUDGE_MODEL, judgeCase, type JudgeResult } from './judge.js';

try { loadEnvFile('.env'); } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    console.error('Could not load local configuration.');
    process.exit(1);
  }
}
const args = process.argv.slice(2);
const judgeEnabled = args.includes('--judge');
const ids = args.filter(arg => arg !== '--judge');
if (ids.some(id => !cases.some(testCase => testCase.id === id))) {
  console.error('Choose case IDs:', cases.map(testCase => testCase.id).join(', '));
  process.exit(1);
}
const selected = ids.length ? cases.filter(testCase => ids.includes(testCase.id)) : cases;
const records: (ReturnType<typeof scoreCase> & {
  id: string; input: string; result: Awaited<ReturnType<typeof suggestTrip>>; elapsedMs: number;
  judge?: JudgeResult; judgeElapsedMs?: number;
})[] = [];
for (const testCase of selected) {
  const result = await suggestTrip(testCase.input);
  const scores = scoreCase(testCase, result);
  const elapsedMs = result.trace.at(-1)?.elapsedMs ?? 0;
  const record: (typeof records)[number] = { id: testCase.id, input: testCase.input, result, elapsedMs, ...scores };
  if (judgeEnabled) {
    const started = performance.now();
    record.judge = await judgeCase(testCase.input, result);
    record.judgeElapsedMs = Math.round(performance.now() - started);
    console.log(`${testCase.id}: judge=${record.judge.status}; ${record.judge.status === 'scored'
      ? `preferenceFit=${record.judge.scores.preferenceFit}/5, explanationQuality=${record.judge.scores.explanationQuality}/5`
      : record.judge.status === 'error' ? record.judge.code : record.judge.reason}`);
  }
  records.push(record);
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
  constraints: mean('constraints'), grounding: mean('grounding'),
  ...(judgeEnabled ? { judge: (() => {
    const scored = records.flatMap(record => record.judge?.status === 'scored' ? [record.judge.scores] : []);
    const average = (key: 'preferenceFit' | 'explanationQuality') => scored.length
      ? scored.reduce((total, scores) => total + scores[key], 0) / scored.length : null;
    return { model: process.env.OPENROUTER_JUDGE_MODEL?.trim() || DEFAULT_JUDGE_MODEL,
      requested: records.length, completed: scored.length,
      errors: records.filter(record => record.judge?.status === 'error').length,
      skipped: records.filter(record => record.judge?.status === 'skipped').length,
      preferenceFit: average('preferenceFit'), explanationQuality: average('explanationQuality') };
  })() } : {}) };
await mkdir('eval-results', { recursive: true });
const json = JSON.stringify({ timestamp: new Date().toISOString(), summary, cases: records }, null, 2);
const secret = process.env.OPENROUTER_API_KEY?.trim();
await writeFile('eval-results/latest.json', secret ? json.replaceAll(secret, '[REDACTED]') : json);
console.log('Summary:', JSON.stringify(summary));
console.log('Sanitized result/trace report: eval-results/latest.json');
if (summary.passed !== summary.attempted || (summary.judge?.errors ?? 0) > 0) process.exitCode = 1;