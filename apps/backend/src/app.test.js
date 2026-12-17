import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { app, createApp } from './app.js';

test('GET /api/health works without Azure credentials', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

import { BlobServiceClient } from '@azure/storage-blob';
import { connectStorage } from './storage.js';

async function start(t, connect) {
  const server = createApp(connect).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port + '/api/images';
}

const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body });

test('rejects bad requests and hides connection errors', async t => {
  const url = await start(t, async () => { throw new Error('secret'); });
  for (const query of ['?limit=0', '?limit=101', '?limit=1&limit=2', '?continuationToken=']) {
    assert.equal((await fetch(url + query)).status, 400);
  }
  for (const body of ['{', '{}', '{"fileName":"a","size":1,"type":"image/svg+xml"}']) {
    assert.equal((await fetch(url + '/upload-url', post(body))).status, 400);
  }
  assert.equal((await fetch(url + '/foo%2Fbar', { method: 'DELETE' })).status, 400);
  const response = await fetch(url);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /secret/);
});

test('HTTP upload grants, direct PUT, paging and deletion', { skip: process.env.TEST_AZURITE !== '1' }, async t => {
  const connection = 'UseDevelopmentStorage=true';
  const name = 'api-' + Date.now();
  const container = BlobServiceClient.fromConnectionString(connection).getContainerClient(name);
  await container.create();
  t.after(() => container.delete());
  const url = await start(t, () => connectStorage({
    AZURE_STORAGE_CONNECTION_STRING: connection, AZURE_STORAGE_CONTAINER: name
  }));
  for (let i = 0; i < 2; i++) {
    const grant = await fetch(url + '/upload-url', post(JSON.stringify({
      fileName: 'sample.png', type: 'image/png', size: 3
    })));
    assert.equal(grant.status, 200);
    assert.equal(grant.headers.get('cache-control'), 'no-store');
    const upload = await grant.json();
    assert.equal((await fetch(upload.url, { method: 'PUT', headers: upload.headers, body: 'abc' })).status, 201);
  }
  const first = await (await fetch(url + '?limit=1')).json();
  assert.ok(first.nextToken);
  const second = await (await fetch(url + '?limit=1&continuationToken=' + encodeURIComponent(first.nextToken))).json();
  assert.equal(second.nextToken, null);
  assert.notEqual(first.images[0].id, second.images[0].id);
  assert.equal(await (await fetch(first.images[0].url)).text(), 'abc');
  const remove = () => fetch(url + '/' + first.images[0].id, { method: 'DELETE' });
  assert.equal((await remove()).status, 204);
  assert.equal((await remove()).status, 404);
  assert.equal((await (await fetch(url)).json()).images.length, 1);
});
