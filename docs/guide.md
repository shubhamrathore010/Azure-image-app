# How the gallery works

Start with the [setup instructions](../README.md). Follow one file from the browser to storage and back.

## Architecture

```mermaid
flowchart LR
  A[React in browser] -->|API requests| B[Vite proxy]
  B -->|/api| C[Express]
  C -->|Properties, list and delete| D[Private Blob container]
  A -->|Signed PUT and GET| D
  E[Shared validation] --> A
  E --> C
```

| Question | Source |
| --- | --- |
| How are files selected and queued? | [Upload page](../apps/frontend/src/main.jsx) |
| How does progress work? | [XHR upload](../apps/frontend/src/upload.js) |
| How are pagination and downloads handled? | [Gallery](../apps/frontend/src/Gallery.jsx) |
| Where are filenames and sizes checked? | [Shared rules](../packages/shared/src/index.js) and [storage service](../apps/backend/src/storage.js) |
| How are HTTP requests handled? | [Express routes](../apps/backend/src/app.js) |
| How does local routing work? | [Vite proxy](../apps/frontend/vite.config.js) and [Express startup](../apps/backend/src/server.js) |

A storage account hosts containers. A container holds blobs. Each uploaded image is a block blob named `images/<uuid>.<extension>`. The slash is part of the blob name. The app uses it as a prefix when listing. Two uploads of the same filename get different UUIDs. Blob metadata stores the original filename as Base64 so names such as `café.png` can travel in an HTTP header. Base64 is reversible and provides no secrecy.

## Follow an upload

```mermaid
sequenceDiagram
  participant B as Browser
  participant E as Express
  participant A as Azure Blob Storage
  B->>E: POST /api/images/upload-url with file details
  E->>E: Validate details and sign a blob URL
  E-->>B: URL, expiry and required headers
  B->>A: OPTIONS preflight when required
  A-->>B: Allowed origin, method and headers
  B->>A: PUT raw file bytes to signed URL
  A-->>B: 201 Created
  B->>E: GET /api/images
  E->>A: List one page with metadata
  A-->>E: Blob items and continuation token
  E-->>B: Image records with signed read URLs
  B->>A: GET each image directly
```

A [shared access signature](https://learn.microsoft.com/en-us/azure/storage/common/storage-sas-overview) grants temporary access to a specific resource. Express uses the account key locally to sign each URL. Anyone holding that URL can exercise the granted permission until expiry. Treat the whole URL as a secret.

| Link | Permission | Lifetime | Use |
| --- | --- | --- | --- |
| Upload | Create (`c`) | 5 minutes | Create one named blob |
| Preview and download | Read (`r`) | 15 minutes | Fetch one blob |

The browser sends bytes using XMLHttpRequest so it can track progress. The UI caps progress at 99% until Azure returns 201. A network timeout can leave the outcome uncertain. Check the gallery before retrying if duplicates matter.

[Azure CORS](https://learn.microsoft.com/en-us/rest/api/storageservices/cors-support-for-the-azure-storage-services) governs browser requests across origins. Azure also checks the SAS. Deletion goes through Express, so the browser receives no delete SAS.

## API reference

Use relative URLs through Vite. Error responses have an `error` string. Image routes set `Cache-Control: no-store`.

### GET /api/health

Returns HTTP 200 with `{"status":"ok"}`. Storage connects lazily on the first valid image request.

### POST /api/images/upload-url

Send JSON with Content-Type `application/json`. The request body limit is 8 KiB. File size is an integer in bytes from 1 to 5,242,880. Use a filename up to 255 characters with an extension matching `image/jpeg`, `image/png` or `image/webp`. JPEG accepts .jpg and .jpeg.

```json
{"fileName":"lake.png","type":"image/png","size":2048}
```

Example HTTP 200 response with illustrative values and a redacted URL.

```json
{
  "blobName": "images/9f868752-f5c6-4b84-8cfa-e103536d32dd.png",
  "url": "<signed upload URL>",
  "expiresAt": "2026-01-01T10:05:00.000Z",
  "headers": {
    "x-ms-blob-type": "BlockBlob",
    "Content-Type": "image/png",
    "x-ms-meta-filename": "bGFrZS5wbmc="
  }
}
```

Send the returned headers and raw File as the body of a [PUT Blob request](https://learn.microsoft.com/en-us/rest/api/storageservices/put-blob). Do not wrap the bytes in multipart form data.

### GET /api/images?limit=12

The optional limit ranges from 1 through 100 and defaults to 12. The optional `continuationToken` is the previous response's `nextToken`. An example last page follows.

```json
{
  "images": [{
    "id": "9f868752-f5c6-4b84-8cfa-e103536d32dd.png",
    "blobName": "images/9f868752-f5c6-4b84-8cfa-e103536d32dd.png",
    "fileName": "lake.png",
    "uploadedAt": "2026-01-01T10:01:00.000Z",
    "url": "<signed read URL>",
    "expiresAt": "2026-01-01T10:16:00.000Z"
  }],
  "nextToken": null
}
```

The [Azure listing API](https://learn.microsoft.com/en-us/azure/storage/blobs/storage-blobs-list-javascript) provides a continuation token. Keep the token opaque and encode it with URLSearchParams. The gallery preserves Azure listing order, so a new UUID may appear on any page.

| Action | Page-start tokens in React | Request |
| --- | --- | --- |
| Open gallery | [empty] | Omit the token |
| Next | [empty, A] | Send A from page 1 |
| Next | [empty, A, B] | Send B from page 2 |
| Previous | [empty, A] | Send A again |

A null nextToken disables Next. Refresh requests the same page with fresh links. Reloading the browser resets the token history. If deletion empties the final page, the gallery steps back.

### DELETE /api/images/:id

Use the returned UUID and extension without the `images/` prefix. Express validates the ID and deletes the blob. Success returns 204 with no body. A missing blob returns 404. The UI treats an already missing blob as removed and reloads the listing.

| Status | Common cause |
| --- | --- |
| 400 | Invalid image details, malformed JSON, page parameters or image ID |
| 404 | Missing image or route |
| 413 | JSON request exceeds 8 KiB |
| 415 | Upload grant request lacks JSON content type |
| 503 | Storage configuration or service failure |

## Hands-on verification

Use disposable images. These browser exercises write to your configured account and may incur Azure charges.

1. Open developer tools and select Network. Upload one small image. Find the JSON POST to Express and the larger PUT to Azure. Confirm the PUT returns 201. Keep signed URLs private.
2. Upload another image with the same name. Compare their IDs in the listing. Download one and compare it to the original.
3. With 13 images in a fresh container, move to page 2 and back. Inspect how the query changes. Return to page 2, cancel deletion, then confirm deletion of your disposable image. Check that page 1 returns.
4. Leave the gallery open for over 15 minutes. Select Refresh and check the new expiry. An image already rendered may remain visible after its link expires.

## Limits before deployment

The app is unauthenticated. Container privacy alone cannot restrict who uses Express. Before public deployment, add authentication, per-user authorization, quotas and rate limits. Prefer managed identity with user delegation SAS where supported. The API validates declared attributes only. A modified client can upload different bytes or a larger file. For untrusted uploads, quarantine files and verify actual size and decoded image content before serving them. The grid fetches original files, so consider thumbnails for larger collections.
