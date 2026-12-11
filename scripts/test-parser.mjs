import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { startLocalBridgeServer } = require('../electron/lk21-engine.cjs');

const { server, baseUrl } = await startLocalBridgeServer();
try {
  const t0 = Date.now();
  const homeRes = await fetch(`${baseUrl}/api/home`);
  assert.equal(homeRes.status, 200);
  const home = await homeRes.json();
  console.log(
    `HOME OK in ${Date.now() - t0}ms | source="${home.targetUrl}" | categories=${home.categories.length} | heroPool=${home.heroPool.length} | first="${home.heroPool[0]?.title}"`
  );
  assert.ok(home.categories.length > 0, 'Home must return categories');
  assert.ok(home.heroPool.length > 0, 'Home must return heroPool');

  const t1 = Date.now();
  const searchRes = await fetch(`${baseUrl}/api/search?q=interstellar`);
  assert.equal(searchRes.status, 200);
  const search = await searchRes.json();
  console.log(
    `SEARCH OK in ${Date.now() - t1}ms | results=${search.results.length} | top="${search.results[0]?.title}"`
  );
  assert.ok(search.results.length > 0, 'Search must return results');

  const t2 = Date.now();
  const detailUrl = search.results[0].targetUrl;
  const detailRes = await fetch(`${baseUrl}/api/detail?url=${encodeURIComponent(detailUrl)}`);
  assert.equal(detailRes.status, 200);
  const detail = await detailRes.json();
  console.log(
    `DETAIL OK in ${Date.now() - t2}ms | title="${detail.title}" | servers=${detail.servers.length} | firstServer="${detail.servers[0]?.label}" -> ${detail.servers[0]?.resolvedUrl}`
  );
  assert.ok(detail.servers.length > 0, 'Detail must return playable servers');

  const t3 = Date.now();
  const catRes = await fetch(`${baseUrl}/api/catalog?path=%2Fseries&page=1`);
  assert.equal(catRes.status, 200);
  const cat = await catRes.json();
  console.log(`CATALOG /series OK in ${Date.now() - t3}ms | items=${cat.items.length}`);
  assert.ok(cat.items.length > 0, 'Catalog /series must return items');
} finally {
  server.close();
}
