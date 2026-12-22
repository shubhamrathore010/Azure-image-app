const { app } = require('@azure/functions');
const { BlobServiceClient } = require('@azure/storage-blob');
const sharp = require('sharp');

const supportedTypes = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp']
]);

function extensionOf(name) {
  const match = /\.[^.]+$/.exec(name.toLowerCase());
  return match?.[0] ?? '';
}

function getStorage() {
  const connection = process.env.BLOB_STORAGE_CONNECTION_STRING;
  const containerName = process.env.THUMBNAIL_CONTAINER;
  if (!connection || !containerName) {
    throw new Error('Missing BLOB_STORAGE_CONNECTION_STRING or THUMBNAIL_CONTAINER');
  }
  return BlobServiceClient.fromConnectionString(connection).getContainerClient(containerName);
}

async function processImage(blob, context) {
  const name = context.triggerMetadata?.name;
  if (typeof name !== 'string' || !name.startsWith('images/')) {
    context.log(`Ignoring blob outside images/: ${name ?? '<unknown>'}`);
    return;
  }

  const content = Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  const extension = extensionOf(name);
  const contentType = supportedTypes.get(extension);
  if (!contentType) {
    context.log(`Ignoring unsupported image: ${name}`);
    return;
  }

  const thumbnail = await sharp(content)
    .resize(200, 200, { fit: 'cover', position: 'centre' })
    .toBuffer();

  const output = getStorage().getBlockBlobClient(name);
  await output.uploadData(thumbnail, {
    blobHTTPHeaders: { blobContentType: contentType },
    metadata: { source: 'image-processor', width: '200', height: '200' },
    overwrite: true
  });

  context.log(`Created thumbnail ${name} (${thumbnail.length} bytes)`);
}

app.storageBlob('processImage', {
  path: 'gallery/{name}',
  connection: 'BLOB_STORAGE_CONNECTION_STRING',
  source: 'EventGrid',
  handler: processImage
});

module.exports = { processImage };
