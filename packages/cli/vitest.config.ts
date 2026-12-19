import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: false,
    environment: 'node',
    coverage: {
      reporter: ['text', 'json-summary'],
    },
  },
  resolve: {
    alias: {
      '@reaatech/llm-cost-telemetry': path.resolve(__dirname, '../core/src/index.ts'),
      '@reaatech/llm-cost-telemetry-aggregation': path.resolve(
        __dirname,
        '../aggregation/src/index.ts',
      ),
      '@reaatech/llm-cost-telemetry-calculator': path.resolve(
        __dirname,
        '../calculator/src/index.ts',
      ),
      '@reaatech/llm-cost-telemetry-exporters': path.resolve(
        __dirname,
        '../exporters/src/index.ts',
      ),
    },
  },
});
