# Azure image gallery

Upload images from React directly to a private Azure Blob container. Browse, enlarge, download and delete them in a paginated gallery. Express signs temporary URLs and manages the listing. The app uses JavaScript, npm workspaces and plain CSS, with no database.

**Keep this learning app local.** Anyone who can reach the API can request image access and delete files. Use a dedicated container for disposable images.

## Run the app

Use Node.js 22.12+ and npm. Run commands from the repository root.

1. Run `npm ci` on a fresh checkout.
2. If `apps/backend/.env` is already configured, keep it. Otherwise follow [Azure setup](#azure-setup).
3. Run `npm run storage:check -w apps/backend`. A successful check prints `Private container accessible. Listing succeeded.` It reads container properties and requests at most one entry. It does not test writes or browser CORS.
4. Run `npm run dev` and open [the upload page](http://127.0.0.1:5173). Stop both servers with Ctrl+C.

Select or drop JPEG, PNG or WebP files up to 5 MiB each. Remove unwanted previews before selecting **Upload**. The app sends one file at a time. Retry sends only unfinished files. Removing a completed preview leaves the blob in storage.

Select **View images** to open [the gallery](http://127.0.0.1:5173/gallery). Select an image to enlarge it and press Escape to close. **Refresh** renews links on the current page. **Delete** asks for confirmation and removes the blob from the gallery.

## Azure setup

1. Create a storage account and a private Blob container such as `gallery`. Keep anonymous access disabled. This implementation needs an account that permits Shared Key signing.
2. For a new installation, copy [the environment template](apps/backend/.env.example) to `apps/backend/.env`. Set `AZURE_STORAGE_CONNECTION_STRING` to the HTTPS connection string from the account's **Access keys** page. Set `AZURE_STORAGE_CONTAINER` to the container name alone. The account name is already in the connection string.
3. Keep the file local and Git-ignored. Never paste keys or signed URLs into chats, logs, screenshots or frontend code.
4. Open **Resource sharing (CORS)** for the storage account. Add this rule under **Blob service** and save.

| Setting | Value |
| --- | --- |
| Allowed origins | `http://127.0.0.1:5173` |
| Allowed methods | `PUT, GET, HEAD` |
| Allowed headers | `content-type,x-ms-blob-type,x-ms-meta-filename` |
| Exposed headers | `ETag,x-ms-request-id` |
| Max age | 600 seconds |

Use the exact browser origin above. Restart both processes after changing the backend environment. Express defaults to port 3000. Vite reads `PORT` from the backend configuration for its API proxy.

## Verify locally

| Command | Coverage |
| --- | --- |
| `npm test` | Backend tests, with emulator cases skipped |
| `npm run build` | Production frontend bundle in `apps/frontend/dist` |
| `npm audit` | Known dependency advisories |
| `curl http://127.0.0.1:5173/api/health` | Running Vite proxy and Express, independent of Azure |

For storage integration tests, start a temporary Azurite 3 Blob service in one terminal.

```sh
npx --yes --package azurite@3 azurite-blob --inMemoryPersistence --skipApiVersionCheck --disableTelemetry
```

In another terminal run `TEST_AZURITE=1 npm test`. The integration tests use temporary containers on the emulator at port 10000, independent of your Azure settings. Stop Azurite with Ctrl+C. These tests do not switch the running browser app to Azurite.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Health succeeds but image routes return 503 | Run the storage check. Verify the container name, privacy, connection string and account access settings. |
| Browser upload fails after the API returns 200 | Inspect the OPTIONS and PUT status in browser developer tools. Check the exact origin and Blob service CORS headers. |
| Preview unavailable or download fails after a pause | Select Refresh to request fresh read URLs. |
| Upload rejected before it starts | Check the extension, declared MIME type and nonzero size. The maximum is 5,242,880 bytes. |
| An existing blob is missing | The gallery lists the `images/` prefix. Use a dedicated container with app-generated files. |

Continue with the [architecture, API reference and hands-on exercises](docs/guide.md).
