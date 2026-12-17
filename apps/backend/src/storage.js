import { randomUUID } from 'node:crypto';
import { BlobServiceClient, BlobSASPermissions, SASProtocol, StorageSharedKeyCredential } from '@azure/storage-blob';
import { extensions, safeName, imageTypes, maxImageBytes } from '@gallery/shared';

function originalName(blob) {
  const name = Buffer.from(blob.metadata?.filename ?? '', 'base64').toString();
  return safeName(name, blob.name.split('.').pop()) ? name : blob.name.slice(7);
}

export function validateUpload({ fileName, type, size }) {
  if (!imageTypes.includes(type) || !Number.isInteger(size) || size < 1 ||
      size > maxImageBytes || !safeName(fileName, extensions[type])) {
    throw new RangeError('Invalid image details');
  }
}

export const imageId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(?:jpg|png|webp)$/;

export async function connectStorage(env = process.env) {
  const connection = env.AZURE_STORAGE_CONNECTION_STRING;
  const name = env.AZURE_STORAGE_CONTAINER;
  if (!connection || !name) throw new Error('Missing storage configuration');
  if (!/^(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(name)) {
    throw new Error('Invalid container name');
  }
  const local = connection === 'UseDevelopmentStorage=true';
  const service = BlobServiceClient.fromConnectionString(connection);
  if (!(service.credential instanceof StorageSharedKeyCredential) ||
      (!local && !service.url.startsWith('https://'))) {
    throw new Error('Expected an HTTPS account key connection string');
  }
  const container = service.getContainerClient(name);
  if ((await container.getProperties()).blobPublicAccess) {
    throw new Error('The image container must be private');
  }

  async function sign(blobName, permission, minutes) {
    const expiresOn = new Date(Date.now() + minutes * 60000);
    const extension = blobName.split('.').pop();
    const url = await container.getBlobClient(blobName).generateSasUrl({
      permissions: BlobSASPermissions.parse(permission),
      expiresOn,
      ...(permission === 'r' && {
        contentType: imageTypes.find(type => extensions[type] === extension) ?? 'application/octet-stream',
        cacheControl: 'private, no-store'
      }),
      protocol: local ? SASProtocol.HttpsAndHttp : SASProtocol.Https
    });
    return { url, expiresAt: expiresOn.toISOString() };
  }

  return {
    async createUpload({ fileName, type, size }) {
      validateUpload({ fileName, type, size });
      const blobName = 'images/' + randomUUID() + '.' + extensions[type];
      return {
        blobName,
        ...await sign(blobName, 'c', 5),
        headers: {
          'x-ms-blob-type': 'BlockBlob',
          'Content-Type': type,
          'x-ms-meta-filename': Buffer.from(fileName).toString('base64')
        }
      };
    },

    async deleteImage(id) {
      if (!imageId.test(id)) throw new RangeError('Invalid image ID');
      const result = await container.getBlobClient('images/' + id).deleteIfExists();
      return result.succeeded;
    },

    async listImages({ limit, continuationToken }) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new RangeError('Invalid page size');
      }
      const pages = container.listBlobsFlat({ prefix: 'images/', includeMetadata: true })
        .byPage({ maxPageSize: limit, continuationToken });
      const { value } = await pages.next();
      const images = await Promise.all(value.segment.blobItems.map(async blob => ({
        id: blob.name.slice(7),
        blobName: blob.name,
        fileName: originalName(blob),
        uploadedAt: blob.properties.createdOn ?? blob.properties.lastModified,
        ...await sign(blob.name, 'r', 15)
      })));
      return { images, nextToken: value.continuationToken || null };
    }
  };
}
