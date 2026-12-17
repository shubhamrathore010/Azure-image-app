import test from 'node:test';
import assert from 'node:assert/strict';
import { BlobServiceClient } from '@azure/storage-blob';
import { connectStorage, validateUpload } from './storage.js';

test('missing configuration fails closed', async () => {
  await assert.rejects(connectStorage({}), /Missing storage/);
});

test('private blob round trip and pagination', { skip: process.env.TEST_AZURITE !== '1' }, async t => {
  const connection = 'UseDevelopmentStorage=true';
  const name = 'gallery-' + Date.now();
  const container = BlobServiceClient.fromConnectionString(connection).getContainerClient(name);
  await container.create();
  t.after(() => container.delete());
  const env = { AZURE_STORAGE_CONNECTION_STRING: connection, AZURE_STORAGE_CONTAINER: name };
  const storage = await connectStorage(env);
  assert.deepEqual(await storage.listImages({ limit: 1 }), { images: [], nextToken: null });
  const body = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');
  const details = { fileName: 'café.png', type: 'image/png', size: body.length };
  await assert.rejects(storage.createUpload({ ...details, size: 5242881 }), RangeError);
  await assert.rejects(storage.createUpload({ ...details, type: 'text/html' }), RangeError);
  for (let i = 0; i < 2; i++) {
    const { url, headers } = await storage.createUpload(details);
    checkGrant(url, 'c', 5);
    const put = () => fetch(url, { method: 'PUT', headers, body });
    assert.equal((await put()).status, 201);
    assert.equal((await put()).ok, false);
    assert.equal((await fetch(url)).ok, false);
  }
  const first = await storage.listImages({ limit: 1 });
  assert.ok(first.nextToken);
  const second = await storage.listImages({ limit: 1, continuationToken: first.nextToken });
  assert.equal(second.nextToken, null);
  assert.notEqual(first.images[0].blobName, second.images[0].blobName);
  for (const image of [...first.images, ...second.images]) {
    checkGrant(image.url, 'r', 15);
    assert.equal((await fetch(image.url, { method: 'DELETE' })).status, 403);
    assert.equal(new URL(image.url).searchParams.get('rsct'), 'image/png');
    assert.equal(image.fileName, details.fileName);
    assert.equal((await fetch(image.url.split('?')[0])).ok, false);
    assert.deepEqual(Buffer.from(await (await fetch(image.url)).arrayBuffer()), body);
  }
  await container.setAccessPolicy('blob');
  await assert.rejects(connectStorage(env), /must be private/);
});

test('filenames must match image type and avoid path or direction overrides', () => {
  const check = fileName => validateUpload({ fileName, type: 'image/jpeg', size: 5242880 });
  check('Photo.JPEG');
  for (const name of ['a.png', '../a.jpg', 'a.jpg.exe', 'a\u202e.jpg']) {
    assert.throws(() => check(name), RangeError);
  }
});

function checkGrant(url, permission, minutes) {
  const query = new URL(url).searchParams;
  assert.equal(query.get('sp'), permission);
  assert.equal(query.get('sr'), 'b');
  const remaining = Date.parse(query.get('se')) - Date.now();
  assert.ok(remaining <= minutes * 60000 && remaining > minutes * 60000 - 10000);
}
