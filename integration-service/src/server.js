import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createIntegrationApp } from './app.js';

const envPath = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const cfg = loadConfig();
const app = createIntegrationApp({ cfg });

const server = app.listen(cfg.port, () => {
  console.log(`BerangkatPas Integration Service listening on :${cfg.port}`);
  console.log(`  Core STB : ${cfg.berangkatpas.baseUrl}`);
  console.log(`  CuliNear : ${cfg.culinear.baseUrl}`);
  console.log(`  StepSafe : ${cfg.stepsafe.baseUrl}`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
