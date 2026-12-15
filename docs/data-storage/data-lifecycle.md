# Data Lifecycle

## Create

| Data | Creation path | Persistence behavior |
|---|---|---|
| Company | `CompaniesPage` validates and trims code/name, creates `newId("co")`, then calls `companies.add()` | One read-write IndexedDB transaction; duplicate unique code is reported as a domain error |
| Invoice | `NewInvoicePage` calls `createInvoice()` and writes it with `invoices.put()` | Invoice contains an initially empty `items` array and timestamps |
| Invoice item | Scan or manual entry calls `InvoiceSession.addItem()` → `invoiceOps.addItem()` | Creates a distinct embedded item with generated `row-...` ID, `position`, and `quantity: 0`; the updated invoice is queued for `put()` |
| Invoice image | `InvoiceGalleryPage.addFiles()` validates a file and calls `invoiceImages.add()` | File Blob and metadata are added after checking the parent invoice in the same read-write transaction |
| LAN settings | Communications settings validates and trims the form, then calls `settings.setLan()` | Writes `{ key: "lan", value: settings }` in the settings store |
| Product catalog | Repository `replaceAll(products)` | Clears and repopulates the store in one transaction. No current UI flow invokes it to synchronize an API response |

## Read

- Repositories read through IndexedDB readonly transactions or direct readonly requests.
- `InvoiceRepository.list()` reads all invoices and sorts them by descending invoice date, then descending creation timestamp.
- `CompanyRepository.list()` reads all companies and sorts by localized company name.
- `InvoicePage` loads a single invoice by ID before creating an `InvoiceSession`; missing or unreadable data is presented as a missing invoice state.
- `HistoryPage` loads invoices and companies and separately counts image records per invoice.
- `InvoiceGalleryPage` loads the invoice, then lists associated images by `invoice_id`.
- `getLan()` reads the `lan` row and overlays any stored fields on default LAN settings. It does not create a settings row during a read.
- The `useProductMap` hook reads all local products and builds an in-memory GTIN-to-name map for row rendering.

## Update

### Invoice updates

Pure functions in `src/core/invoice/invoiceOps.ts` return new invoice snapshots. `InvoiceSession` replaces its in-memory snapshot, notifies subscribers, and marks it dirty. Its drain loop writes snapshots to the invoice repository sequentially. This supports quick consecutive scan/manual edits without issuing parallel writes from the session.

The session exposes `flush()` to await an outstanding write and tracks `saved`, `saving`, or `error` state plus `lastError`. Failed repository writes are recorded; callers can invoke `retrySave()`. A change is first reflected in the session's in-memory snapshot, so a failed write can leave the displayed session ahead of durable IndexedDB state until a successful retry.

Item changes affect the containing invoice record:

- `updateItem` changes item fields while retaining fields not in the patch, including `quantity`.
- `setItemQuantity` stores a floored nonnegative value; old missing quantity is interpreted as zero by the operation/UI/payload fallback.
- `removeItem` removes the row and reindexes remaining positions.
- Item order is represented in the items array/`position`; no separate row store exists.

Invoice metadata editing in `HistoryPage` reads the latest invoice, updates its metadata and `updated_at`, then writes it with `invoices.put()`.

### Other updates

- Company update uses IndexedDB `put()` and maps unique-code constraint failures to `DuplicateCompanyCodeError`.
- Product replacement uses one transaction for clear-and-repopulate.
- LAN settings update the `lan` row with `put()`.
- The gallery does not edit image bytes/metadata in place; it adds or removes image records.

## Delete

- Deleting an item edits the parent invoice record and saves it through the invoice session.
- Deleting a company removes only that company record. Invoices that reference its ID are not deleted or rewritten; the UI renders a missing-company fallback.
- Deleting an image removes only that image record.
- Deleting an invoice removes it and all images whose `invoice_id` matches, within one read-write transaction spanning both stores. Items are embedded and disappear with the invoice.
- PWA cache version cleanup is separate: the service worker removes cache names other than its current shell cache and does not clear IndexedDB or LocalStorage.

## Import, export, and network transfer

No general application-level import/export of companies, invoices, item rows, or image archives was found. File selection in the gallery is an image-attachment create flow, not a whole-database importer.

`HttpServerApi` has methods to GET remote companies/products and POST an invoice payload. The settings connection test only displays the fetched company count; it does not save that result. `getProducts()` is implemented but not called by the current UI to populate the product store. `replaceAll()` exists in the repository, but a current network-to-store product synchronization path is not implemented.

For invoice sending, `HistoryPage` fetches the latest invoice from IndexedDB and builds a projection containing invoice metadata, company code/name, item `position`, `gtin`, nullable `exp` and `lot`, `quantity` (legacy missing values become `0`), and `sent_at`. The response is shown in UI state; the client does not persist a sent-history record. The raw barcode, UID, and image Blobs are not in this payload.

## Transactions and consistency

- Store creation and index creation occur in the IndexedDB version-change upgrade transaction.
- Repository writes use read-write IndexedDB transactions; reads use readonly transactions or `reqResult` for requests.
- `runTx()` resolves on transaction `complete`, and rejects on transaction error or abort. `openAppDb()` rejects when IndexedDB is unavailable, open fails, or an upgrade is blocked.
- Image add verifies parent existence and inserts the image within one transaction. Invoice deletion removes parent and children within one transaction, preventing a successful completion with only one of those repository operations applied.
- Company uniqueness is enforced by the IndexedDB unique index. Other type-level fields do not receive general runtime validation from the object store.
- `InvoiceSession` serializes its own writes for one live invoice session. The code does not implement a general cross-tab locking or conflict-resolution protocol for arbitrary concurrent edits. The invoice delete UI uses `BroadcastChannel` to ask an open editor to flush and mark itself deleted before repository deletion; this is a focused deletion coordination path, not a general multi-writer synchronization layer.
- IndexedDB transaction completion is the application's write-completion signal. The implementation does not set a custom transaction durability option or promise protection from browser eviction, profile deletion, private-mode restrictions, or hardware failure.

## Errors and storage limits

- Missing IndexedDB, open errors, and blocked upgrades reject database opening.
- Request/transaction errors and aborts reject repository operations.
- Company uniqueness errors are mapped to `DuplicateCompanyCodeError`.
- Gallery file validation rejects non-image types, zero bytes, and files over 20 MiB. Quota errors receive a specific user-facing message.
- LAN errors are network errors and are not local-storage errors. No remote response fallback or persistence retry is implied.
- Storage dashboard estimates use browser Storage APIs and approximate per-store scans; estimates can be unavailable or partial and are not exact quotas.
- `requestPersistentStorage()` calls `navigator.storage.persist()` only when the user requests it in storage settings. Support/grant is browser-dependent.

## Lifecycle diagram

```mermaid
flowchart TD
  A[Scan raw string or manual item form] --> B[Parser / input validation]
  B --> C[InvoiceSession in-memory snapshot]
  C -->|queued put| D[(IndexedDB invoices; embedded items)]
  E[Create invoice] --> D
  F[Select image File] --> G[Validate MIME, size, nonempty]
  G --> H[Read-write transaction checks invoice and adds Blob]
  H --> I[(IndexedDB invoiceImages)]
  J[Read invoice in history] --> D
  J --> K[Build LAN JSON from latest stored invoice]
  K --> L[POST to configured LAN server]
  M[Delete invoice request] --> N[BroadcastChannel flush/mark-deleted coordination]
  N --> O[One read-write transaction deletes invoice and indexed images]
  O --> D
  O --> I
```

## Open questions and implementation boundaries

- There is no application-level database export/import feature in the current source.
- There is no product sync flow in the current UI, despite the API method and repository replacement method being available.
- There is no generic cross-tab merge or locking mechanism for concurrent edits.
- Browser-specific quota/eviction and exact durability behavior cannot be established from application code alone.
