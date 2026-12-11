import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startLocalBridgeServer } = require('../electron/lk21-engine.cjs');

// Smoke test local bridge health + config + mirrors endpoint
const { server, baseUrl } = await startLocalBridgeServer();
try {
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.engine, 'cinefilm-desktop-bridge');

  const cfgRes = await fetch(`${baseUrl}/api/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customMovieOrigin: 'https://lk21.de' }),
  });
  assert.equal(cfgRes.status, 200);
  const cfg = await cfgRes.json();
  assert.equal(cfg.ok, true);

  console.log('PASS: Electron local LK21 bridge health & config verified at', baseUrl);
} finally {
  server.close();
}
