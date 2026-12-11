import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startLocalBridgeServer } = require('../electron/lk21-engine.cjs');

const distDir = path.join(process.cwd(), 'dist');
const { server, baseUrl } = await startLocalBridgeServer(distDir);
try {
  // 1. Verify dist/index.html served via HTTP (fixes file:// blank iframe bug!)
  const rootRes = await fetch(`${baseUrl}/`);
  assert.equal(rootRes.status, 200);
  const rootHtml = await rootRes.text();
  assert.ok(rootHtml.includes('<div id="root">'), 'HTTP server must serve dist/index.html');
  console.log('HTTP DIST SERVE OK:', baseUrl);

  // 2. Verify Auto Home (Klik21 primary!)
  const t0 = Date.now();
  const homeRes = await fetch(`${baseUrl}/api/home`);
  assert.equal(homeRes.status, 200);
  const home = await homeRes.json();
  console.log(
    `HOME OK in ${Date.now() - t0}ms | source="${home.targetUrl}" | categories=${home.categories.length} | heroPool=${home.heroPool.length} | first="${home.heroPool[0]?.title}"`
  );
  assert.ok(home.categories.length > 0 && home.heroPool.length > 0);

  // 3. Verify Klik21 Movie Detail + Multi-Server AJAX players
  const movieItem = home.heroPool.find((m) => !m.isSeries) || home.heroPool[0];
  const t1 = Date.now();
  const detRes = await fetch(`${baseUrl}/api/detail?url=${encodeURIComponent(movieItem.targetUrl)}`);
  assert.equal(detRes.status, 200);
  const det = await detRes.json();
  console.log(
    `KLIK21 DETAIL OK in ${Date.now() - t1}ms | title="${det.title}" | servers=${det.servers.length} | first="${det.servers[0]?.label}" -> ${det.servers[0]?.resolvedUrl}`
  );
  assert.ok(det.servers.length > 0, 'Klik21 detail must return playable servers');

  // 4. Verify Search
  const t2 = Date.now();
  const srRes = await fetch(`${baseUrl}/api/search?q=avengers`);
  assert.equal(srRes.status, 200);
  const sr = await srRes.json();
  console.log(`SEARCH OK in ${Date.now() - t2}ms | results=${sr.results.length} | top="${sr.results[0]?.title}"`);
  assert.ok(sr.results.length > 0);

  // 5. Verify Global zero-timeout detail
  const t3 = Date.now();
  const gDetRes = await fetch(`${baseUrl}/api/detail?url=${encodeURIComponent('cinefilm://global/movie/tt0816692')}`);
  assert.equal(gDetRes.status, 200);
  const gDet = await gDetRes.json();
  console.log(
    `GLOBAL DETAIL OK in ${Date.now() - t3}ms | title="${gDet.title}" | servers=${gDet.servers.length} | first="${gDet.servers[0]?.label}"`
  );
  assert.ok(gDet.servers.length >= 6);
} finally {
  server.close();
}
