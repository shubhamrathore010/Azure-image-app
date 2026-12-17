import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { healthPath } from '@gallery/shared';
import { connectStorage, imageId, validateUpload } from './storage.js';

const frontendDirectory = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../frontend/dist'
);

export function createApp(connect = connectStorage) {
  const app = express();
  let pending;
  function storage() {
    pending ??= connect().catch(error => {
      pending = undefined;
      throw error;
    });
    return pending;
  }

  app.get(healthPath, (req, res) => res.json({ status: 'ok' }));
  app.use('/api/images', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.post('/api/images/upload-url', express.json({ limit: '8kb' }), async (req, res) => {
    if (!req.is('application/json')) return res.status(415).json({ error: 'Expected JSON' });
    try {
      validateUpload(req.body ?? {});
    } catch {
      return res.status(400).json({ error: 'Expected a filename, JPEG, PNG or WebP type and size up to 5 MiB' });
    }
    const client = await storage();
    res.json(await client.createUpload(req.body));
  });

  app.get('/api/images', async (req, res) => {
    const { limit = '12', continuationToken } = req.query;
    if (typeof limit !== 'string' || !/^(?:[1-9]\d?|100)$/.test(limit) ||
        (continuationToken !== undefined && (typeof continuationToken !== 'string' ||
          !continuationToken || continuationToken.length > 4096))) {
      return res.status(400).json({ error: 'Invalid page size or continuation token' });
    }
    const client = await storage();
    res.json(await client.listImages({ limit: Number(limit), continuationToken }));
  });

  app.delete('/api/images/:id', async (req, res) => {
    if (!imageId.test(req.params.id)) return res.status(400).json({ error: 'Invalid image ID' });
    const client = await storage();
    if (!await client.deleteImage(req.params.id)) {
      return res.status(404).json({ error: 'Image not found' });
    }
    res.status(204).end();
  });

  app.use(express.static(frontendDirectory));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(frontendDirectory, 'index.html'));
  });

  app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
  app.use((error, req, res, next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    if (error instanceof URIError || error.type === 'entity.parse.failed' ||
        error.code === 'InvalidMarker' || error.code === 'InvalidQueryParameterValue') {
      return res.status(400).json({ error: 'Invalid request' });
    }
    res.status(503).json({ error: 'Image storage unavailable' });
  });
  return app;
}

export const app = createApp();
