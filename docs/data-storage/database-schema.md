# Database Schema

## Database identity

| Property | Implemented value |
|---|---|
| IndexedDB database name | `pharmacy-invoice-db` (`DB_NAME` in `src/core/storage/db.ts`) |
| Current version | `2` (`DB_VERSION`) |
| Default opening path | `openAppDb()` calls `indexedDB.open(name, DB_VERSION)` |
| Test override | `createIndexedDbRepositories(dbName?)` accepts an alternate database name for tests |

The object stores use structured-clone records. TypeScript interfaces document the intended application shape, but the browser does not enforce those interfaces as a runtime schema. The actual IndexedDB-level constraints are the configured key paths and indexes described below.

## Object stores

### `companies`

| Item | Description |
|---|---|
| Source entity | `Company` (`src/core/models.ts`) |
| Purpose | Locally managed distributor/company records used by invoices and LAN invoice payloads |
| Primary key | `id` (`keyPath: "id"`) |
| Indexes | `code`, unique (`unique: true`) |
| Relationships | Referenced by `Invoice.company_id`; no database foreign-key constraint |

| Field | Type | Required in TypeScript | Notes |
|---|---|---:|---|
| `id` | `string` | Yes | Created in the company UI with `newId("co")` |
| `code` | `string` | Yes | Company code; the unique index rejects duplicate values |
| `name` | `string` | Yes | Display name |

Company form submission trims `code` and `name` and rejects empty values. The repository maps an IndexedDB `ConstraintError` from add/update to `DuplicateCompanyCodeError`. These UI checks are not a general runtime validation layer for arbitrary direct repository calls.

### `products`

| Item | Description |
|---|---|
| Source entity | `Product` (`src/core/models.ts`) |
| Purpose | Local GTIN-to-name lookup used while rendering invoice rows |
| Primary key | `gtin` (`keyPath: "gtin"`) |
| Indexes | None configured |
| Relationships | Invoice rows match a product by GTIN in application code; there is no product foreign key |

| Field | Type | Required in TypeScript | Notes |
|---|---|---:|---|
| `gtin` | `string` | Yes | Primary key; `replaceAll` normalizes it using `normalizeGtin` |
| `name_fa` | `string` | Yes | Product display name; the name may be Persian in actual product content |

`ProductRepository.replaceAll()` clears the store and writes normalized entries in one read-write transaction. The current Settings UI describes the list as read-only and future LAN-fed; the present UI calls `products.list()` but does not call `getProducts()` or `replaceAll()` to sync it. `HttpServerApi.getProducts()` exists as a network method, but a connected product-sync/persistence flow is not implemented in the current UI.

### `invoices`

| Item | Description |
|---|---|
| Source entity | `Invoice` with embedded `InvoiceItem[]` (`src/core/models.ts`) |
| Purpose | Invoice metadata and its ordered product rows |
| Primary key | `id` (`keyPath: "id"`) |
| Indexes | `company_id`, non-unique |
| Relationships | `company_id` refers to a company by convention; invoice items are embedded values, not separate records |

| Field | Type | Required in TypeScript | Notes |
|---|---|---:|---|
| `id` | `string` | Yes | Generated with `newId("inv")` for a newly created invoice |
| `invoice_date` | `string` | Yes | UI/model convention is Gregorian ISO date `YYYY-MM-DD` |
| `company_id` | `string` | Yes | Application-level company reference; not enforced by IndexedDB |
| `invoice_number` | `string` | Yes | No unique index is configured |
| `received_date` | `string` | Yes | UI/model convention is Gregorian ISO date `YYYY-MM-DD` |
| `items` | `InvoiceItem[]` | Yes | Ordered array stored inside the invoice record; may be empty |
| `created_at` | `number` | Yes | `Date.now()`-style epoch milliseconds when created |
| `updated_at` | `number` | Yes | Updated by invoice operations; represented as a number |

The embedded `items` array has this shape:

| Field | Type | Required in current TypeScript model | Notes |
|---|---|---:|---|
| `id` | `string` | Yes | Generated with `newId("row")` when an item is created |
| `gtin` | `string` | Yes | Stored as a string, preserving leading zeroes |
| `exp` | `string` | Yes | Raw expiry value, typically `YYMMDD`; empty string represents missing expiry |
| `lot` | `string` | Yes | Lot value as a string; empty string represents missing lot |
| `position` | `number` | Yes | Display/order position, normally one-based and reindexed after row deletion |
| `quantity` | `number` | No | Optional for compatibility with older records; newly added rows get `0`; UI and LAN payload use `0` when absent |

There is no independent `items` object store or item index. Item row edits update the containing invoice record. The source defines no IndexedDB index on `items`, `gtin`, `position`, or `quantity`.

### `invoiceImages`

| Item | Description |
|---|---|
| Source entity | `InvoiceImage` (`src/core/models.ts`) |
| Purpose | Per-invoice image attachments, stored separately from invoice metadata and item rows |
| Primary key | `id` (`keyPath: "id"`) |
| Indexes | `invoice_id` (non-unique); `[invoice_id, created_at]` (`invoice_id_created_at`, non-unique) |
| Relationships | `invoice_id` refers to an invoice; repository add checks that the parent invoice exists |

| Field | Type | Required in TypeScript | Notes |
|---|---|---:|---|
| `id` | `string` | Yes | Generated with `newId("image")` by the gallery |
| `invoice_id` | `string` | Yes | Parent invoice identifier |
| `blob` | `Blob` | Yes | Binary image contents; gallery passes the selected `File` (a Blob subtype) directly |
| `created_at` | `number` | Yes | Creation timestamp in epoch milliseconds |
| `mime_type` | `string` | Yes | Copied from `File.type` |
| `size` | `number` | Yes | Copied from `File.size` in bytes |
| `file_name` | `string \| null` | Yes | File name, or `null` when the browser supplies none |

The compound index is created in schema initialization, while current `listByInvoice` queries the `invoice_id` index and sorts results in JavaScript by `created_at`, then `id`.

### `settings`

| Item | Description |
|---|---|
| Source shape | Inline repository record `{ key: string; value: LanSettings }` in `src/core/storage/repositories.ts` |
| Purpose | Persisted LAN connection settings |
| Primary key | `key` (`keyPath: "key"`) |
| Indexes | None configured |
| Current record key | `lan` |

| Stored member | Type | Required in current LAN model | Notes |
|---|---|---:|---|
| `key` | `string` | Yes | Current settings repository writes the fixed value `"lan"` |
| `value.protocol` | `"http" \| "https"` | Yes | Default is `"http"` |
| `value.host` | `string` | Yes | Default is empty string |
| `value.port` | `string` | Yes | Default is empty string |

`getLan()` reads key `lan` and overlays its stored value onto `DEFAULT_LAN_SETTINGS`. If no row exists, it returns defaults without writing a new record. Form saving trims host and port after validation. Theme and camera preferences are stored separately in LocalStorage.

## Constraints and defaults

- IndexedDB primary-key constraints apply to every object store as shown above.
- Only `companies.code` has an additional unique index. Other uniqueness rules are not encoded in these stores.
- A newly added invoice item has `quantity: 0`; a historical row may omit `quantity`. There is no migration that writes the default into old rows.
- Empty `exp` and `lot` values are stored as strings. For LAN JSON, `buildInvoicePayload()` converts empty `exp`/`lot` to `null` and absent `quantity` to `0`.
- `LanSettings` defaults are `{ protocol: "http", host: "", port: "" }`.
- No invoice-number uniqueness, company foreign key, image foreign key constraint, schema validator, or automatic importer is configured at the IndexedDB layer.

## Sanitized record examples

The following are shape examples derived from source types and constructor logic, not user data:

```json
{
  "id": "inv-example",
  "invoice_date": "2026-01-02",
  "company_id": "co-example",
  "invoice_number": "DEMO-1",
  "received_date": "2026-01-03",
  "items": [
    { "id": "row-example", "gtin": "00000000000001", "exp": "", "lot": "BATCH-A", "position": 1, "quantity": 0 }
  ],
  "created_at": 1767312000000,
  "updated_at": 1767312000000
}
```

A settings record has the shape `{ "key": "lan", "value": { "protocol": "http", "host": "", "port": "" } }`. An image record additionally contains a Blob, which is not represented as a JSON string in IndexedDB.

## Source references

- `src/core/storage/db.ts`: exact key paths, indexes, and database version.
- `src/core/storage/repositories.ts`: repository reads, writes, sorts, and cascades.
- `src/core/models.ts`: TypeScript record definitions and ID generator.
- `src/core/invoice/invoiceOps.ts`: invoice/item creation and update behavior.
- `src/core/api/serverApi.ts`: LAN payload projection and legacy quantity fallback.
