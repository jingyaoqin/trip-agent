import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it.each([{ args: [], debug: '0' }, { args: ['Smoke'], debug: '' }, { args: ['one', 'two'], debug: '1' }])('prints safe JSON and includes trace only in debug mode: $args', ({ args, debug }) => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, OPENROUTER_API_KEY: '', OPENROUTER_MODEL: '', TRIP_DEBUG: debug },
    encoding: 'utf8', timeout: 5_000,
  });
  expect(result.status).toBe(1);
  const output = JSON.parse(result.stdout);
  expect(output).toMatchObject({
    kind: 'error', code: args.length === 1 ? 'configuration_error' : 'validation_error',
  });
  if (debug === '1') expect(output.trace).toEqual([]);
  else expect(output).not.toHaveProperty('trace');
  expect(result.stderr.trim()).toBe(args.length === 1 ? 'configuration_error' : 'validation_error');
});