# Data Storage Architecture Overview

## Scope and evidence

This document describes the storage behavior implemented in the current source tree. It distinguishes persistent browser data from in-memory state, network payloads, and the Progressive Web App (PWA) shell cache. It does not infer server-side persistence or browser guarantees that are not present in the code.

The implementation is centered on `src/core/storage/db.ts` and `src/core/storage/repositories.ts`. `src/core/services.ts` is the composition root: it lazily creates one repository set and returns it to application code through `getRepos()`.

## Architecture

The application uses the browser's native IndexedDB API directly. There is no IndexedDB wrapper dependency. UI and domain code call repository interfaces; the concrete repository implementation is IndexedDB.

```mermaid
flowchart TD
  UI[Pages and UI] -->|repository interfaces| Services[src/core/services.ts]
  Services --> Repos[src/core/storage/repositories.ts]
  Repos -->|transactions and requests| DB[(IndexedDB: pharmacy-invoice-db)]
  Repos -->|invoice and image records| DB
  UI -->|theme preference and selected camera ID| LS[(LocalStorage)]
  SW[public/sw.js] -->|application shell and same-origin GET responses| Cache[(Cache Storage)]
  UI -->|explicit HTTP requests| LAN[Configured LAN server]
  LAN -. response is not automatically persisted .-> UI
```

### Storage technologies

| Technology | Actual use | Persistence boundary |
|---|---|---|
| IndexedDB | Companies, product lookup records, invoices and embedded item rows, invoice image Blobs, and LAN connection settings | Browser-managed, origin-scoped persistent storage; availability and retention remain browser-controlled |
| LocalStorage | `openpharma.theme.v1` and `openpharma.scanner.deviceId` | Small origin-scoped strings; code catches access failures in the theme and scanner paths |
| Cache Storage | PWA shell and same-origin GET responses handled by `public/sw.js` | App/offline resources, not business entities |
| In-memory JavaScript state | React view state, `InvoiceSession`, `ScanProcessor.lastSeen`, and temporary gallery object URLs | Lost when the owning page/component/session is discarded unless separately written to a persistent store |
| LAN HTTP(S) | Explicit GET connection test / endpoint methods and POST of a built invoice payload | Network transfer only; the client code does not persist the remote response as business data |

No use of `sessionStorage` was found in the application source. The browser's storage estimate and persistence APIs are accessed by the settings storage dashboard; persistent storage is requested only after the user invokes the corresponding settings action, not automatically at startup.

## Data ownership and boundaries

- `Company` records are independent entries in the `companies` store. Invoices refer to them by `company_id`; the relationship is application-level, not an IndexedDB foreign key.
- `Product` lookup records are keyed by normalized GTIN. Invoice items store their own GTIN and do not store a product-record ID or copied product name.
- An `Invoice` is one IndexedDB record. Its `items` array is embedded in that record, not stored in a separate object store.
- `InvoiceImage` is stored separately as a Blob record and refers to its invoice through `invoice_id`.
- The `settings` object store currently contains the LAN configuration record under key `lan`. Theme and selected-camera preferences do not use this store.
- Barcode input is parsed into item fields; the raw scanned string and parsed UID are not passed to the invoice repository by the scan pipeline.

## High-level data flow

1. `getRepos()` in `src/core/services.ts` lazily creates `createIndexedDbRepositories()`.
2. Pages load records through repository methods. For example, `NewInvoicePage` reads companies; `InvoicePage` loads an invoice and product names; `HistoryPage` reads invoices, companies, and per-invoice image counts; `InvoiceGalleryPage` reads an invoice and its image records.
3. Invoice operations in `src/core/invoice/invoiceOps.ts` create immutable invoice snapshots. `InvoiceSession` keeps the current snapshot in memory and serializes automatic `put` operations through its write queue.
4. A successful scan supplies parsed `gtin`, `exp`, and `lot` to `addItem`. The raw barcode is not stored as a separate record. Manual entry uses the same item-creation operation.
5. The gallery stores an accepted image `File` as the image record's `blob` field. IndexedDB structured cloning persists the binary data; the gallery creates temporary object URLs for rendering and revokes them on cleanup.
6. LAN sending reads the latest invoice from the repository before building a payload. It is not sourced solely from a temporary row in the UI.

## Business data versus PWA data

`public/sw.js` uses the cache name `pharmacy-invoice-v1`. It caches the app shell and same-origin GET resources. It bypasses cross-origin requests, paths beginning `/api/`, and non-GET requests. These cached responses are not company, invoice, product, settings, or image records. Activating the worker removes other cache names under Cache Storage, while IndexedDB and LocalStorage are separate stores and are not deleted by that cache cleanup.

The service worker is registered by `src/main.tsx` only in production on a secure context. The app can run without a registered worker.

## Source map

| Concern | Source files and symbols |
|---|---|
| Database name, version, object stores, indexes, open/upgrade and transaction helpers | `src/core/storage/db.ts`: `DB_NAME`, `DB_VERSION`, `STORES`, `openAppDb`, `runTx`, `reqResult` |
| Repository contracts and IndexedDB implementation | `src/core/storage/repositories.ts`: repository interfaces, `createIndexedDbRepositories` |
| Shared record types and ID generation | `src/core/models.ts`: `Company`, `Product`, `InvoiceItem`, `Invoice`, `InvoiceImage`, `LanSettings`, `newId` |
| Invoice and item creation/update/delete semantics | `src/core/invoice/invoiceOps.ts` |
| Automatic in-memory invoice state and queued writes | `src/core/invoice/invoiceSession.ts`: `InvoiceSession` |
| Scan input to persisted item fields | `src/core/scan/scanProcessor.ts`: `ScanProcessor.handle` |
| Theme preference | `src/app/theme.tsx`: `THEME_STORAGE_KEY`, `readStoredTheme`, `applyTheme` |
| Selected camera preference | `src/ui/ScannerPanel.tsx`: `openpharma.scanner.deviceId` reads/writes |
| Image file lifecycle | `src/pages/InvoiceGalleryPage.tsx` and `src/core/storage/repositories.ts`: `InvoiceImageRepository` |
| Browser storage estimates and user-triggered persistence request | `src/pages/settings/storageUsage.ts`, `src/pages/settings/StorageSettings.tsx` |
| PWA cache behavior | `public/sw.js`, registration in `src/main.tsx` |
| LAN request and invoice payload | `src/core/api/serverApi.ts`: `buildInvoicePayload`, `HttpServerApi` |

See [Database Schema](./database-schema.md), [Entities and Relationships](./entities-and-relationships.md), [Attachments and Files](./attachments-and-files.md), [Data Lifecycle](./data-lifecycle.md), and [Migrations](./migrations.md).
