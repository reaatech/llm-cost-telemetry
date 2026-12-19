import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const scratch = process.env.RUNNER_TEMP ?? path.resolve(root, '..', '.work');
await mkdir(scratch, { recursive: true });
const temporary = await mkdtemp(path.join(scratch, 'llm-cost-telemetry-packed-'));
const packages = [
  '@reaatech/llm-cost-telemetry',
  '@reaatech/llm-cost-telemetry-aggregation',
  '@reaatech/llm-cost-telemetry-calculator',
  '@reaatech/llm-cost-telemetry-cli',
  '@reaatech/llm-cost-telemetry-exporters',
  '@reaatech/llm-cost-telemetry-mcp',
  '@reaatech/llm-cost-telemetry-observability',
  '@reaatech/llm-cost-telemetry-providers',
];
const run = (command, args, options = {}) =>
  execFileSync(command, args, { encoding: 'utf8', ...options });

try {
  for (const name of packages) {
    run('pnpm', ['--filter', name, 'pack', '--pack-destination', temporary], {
      cwd: root,
      stdio: 'inherit',
    });
  }
  const archives = (await readdir(temporary))
    .filter((file) => file.endsWith('.tgz'))
    .map((file) => path.join(temporary, file));
  assert.equal(archives.length, packages.length);

  const consumer = path.join(temporary, 'consumer');
  await mkdir(consumer);
  await writeFile(
    path.join(consumer, 'package.json'),
    JSON.stringify({ private: true, type: 'module' }),
  );
  run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', ...archives], {
    cwd: consumer,
    stdio: 'inherit',
  });

  await writeFile(
    path.join(consumer, 'esm.mjs'),
    `import assert from 'node:assert/strict';
const names = ${JSON.stringify(packages)};
const modules = await Promise.all(names.map((name) => import(name)));
assert.equal(modules.length, 8);
for (const module of modules) assert.equal(Object.keys(module).length > 0, true);
assert.equal(modules[0].CostSpanSchema.parse({ provider: 'perplexity', model: 'sonar', inputTokens: 0, outputTokens: 0, costUsd: 0 }).provider, 'perplexity');
assert.equal(typeof modules[4].CloudWatchExporter, 'function');
assert.equal(typeof modules[6].CostLogger, 'function');
const budget = new modules[1].BudgetManager({ global: { daily: 1, monthly: 2 } });
await assert.rejects(budget.record({ tenant: 'acme', cost: -1 }), RangeError);
const server = modules[5].createCostTelemetryServer({ maxSpanStoreSize: 1 });
await server.close();
console.log('esm ok');
`,
  );
  run('node', ['esm.mjs'], { cwd: consumer, stdio: 'inherit' });

  await writeFile(
    path.join(consumer, 'cjs.cjs'),
    `const assert = require('node:assert/strict');
const names = ${JSON.stringify(packages)};
const modules = names.map((name) => require(name));
assert.equal(modules.length, 8);
for (const module of modules) assert.equal(Object.keys(module).length > 0, true);
assert.equal(typeof modules[2].calculateCost, 'function');
assert.equal(typeof modules[7].wrapOpenAI, 'function');
(async () => {
  const server = modules[5].createCostTelemetryServer({ maxSpanStoreSize: 1 });
  await server.close();
  console.log('cjs ok');
})().catch((error) => { console.error(error); process.exitCode = 1; });
`,
  );
  run('node', ['cjs.cjs'], { cwd: consumer, stdio: 'inherit' });

  await writeFile(
    path.join(consumer, 'types.ts'),
    `import { CostSpanSchema, type Provider } from '@reaatech/llm-cost-telemetry';
import { BudgetManager, CostAggregator, type AggregatorOptions } from '@reaatech/llm-cost-telemetry-aggregation';
import { calculateCost } from '@reaatech/llm-cost-telemetry-calculator';
import { CloudWatchExporter } from '@reaatech/llm-cost-telemetry-exporters';
import { createCostTelemetryServer, type MCPServerOptions } from '@reaatech/llm-cost-telemetry-mcp';
import { CostLogger } from '@reaatech/llm-cost-telemetry-observability';
import { wrapOpenAI } from '@reaatech/llm-cost-telemetry-providers';
const provider: Provider = 'perplexity';
const options: AggregatorOptions = { dimensions: ['tenant'], timeWindows: ['day'], maxSpans: 1 };
const serverOptions: MCPServerOptions = { maxSpanStoreSize: 1 };
const logger = new CostLogger();
logger.logBudgetAlert('acme', { threshold: 0.8, percentage: 85, action: 'notify' });
void provider; void options; void serverOptions; void CostSpanSchema; void BudgetManager; void CostAggregator;
void calculateCost; void CloudWatchExporter; void createCostTelemetryServer; void wrapOpenAI;
`,
  );
  run(
    'pnpm',
    [
      'exec',
      'tsc',
      '--ignoreConfig',
      '--noEmit',
      '--strict',
      '--skipLibCheck',
      '--module',
      'nodenext',
      '--moduleResolution',
      'nodenext',
      '--target',
      'es2022',
      path.join(consumer, 'types.ts'),
    ],
    { cwd: root, stdio: 'inherit' },
  );

  const help = run('node', [
    path.join(consumer, 'node_modules', '@reaatech', 'llm-cost-telemetry-cli', 'dist', 'cli.js'),
    '--help',
  ]);
  assert.match(help, /report/);
  assert.match(help, /check/);
  assert.match(help, /export/);
  console.log('types and CLI ok');
  console.log('Packed packages verified.');
} finally {
  await rm(temporary, { recursive: true, force: true });
}
