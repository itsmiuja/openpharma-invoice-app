# Database Versioning and Migrations

## Current version and history

The application database is `pharmacy-invoice-db`; `src/core/storage/db.ts` currently sets `DB_VERSION = 2`.

| Database version | Source evidence | Schema change |
|---|---|---|
| 1 | Initial implementation in commit `591aefb` and `DB_VERSION = 1` | Created `companies`, `products`, `invoices`, and `settings` stores with the key paths and indexes described in [Database Schema](./database-schema.md) |
| 2 | Commit `abf6ef9`; current `DB_VERSION = 2` | Added `invoiceImages` with key path `id`, index `invoice_id`, and compound index `[invoice_id, created_at]` |

Version 2 does not rewrite the existing invoice, company, product, or settings records. The migration test in `src/core/storage/invoiceImages.test.ts` opens a version-1 database containing existing invoice/company stores and a record, upgrades it through `openAppDb`, confirms the record remains readable, and confirms `invoiceImages` is present.

## Upgrade procedure in current code

`openAppDb()` calls `indexedDB.open(name, DB_VERSION)` and creates missing stores/indexes inside `request.onupgradeneeded`. The handler uses `objectStoreNames.contains(...)` checks. It does not use an explicit `oldVersion` switch or a separate migration registry.

On a fresh database, the handler creates:

1. `companies` with key path `id` and unique `code` index.
2. `products` with key path `gtin`.
3. `invoices` with key path `id` and non-unique `company_id` index.
4. `settings` with key path `key`.
5. `invoiceImages` with key path `id`, non-unique `invoice_id` index, and non-unique compound `[invoice_id, created_at]` index.

During a version-change upgrade, the existing database connection's version-change transaction provides the atomic boundary for the store/index creation performed by the browser. Existing stores are preserved. The current code only creates indexes in the branch that creates the corresponding store. It does not repair an already-existing store whose index is missing or incorrect.

Opening is rejected when IndexedDB is not available, when the open request errors, or when the upgrade is blocked by another open connection. A lower requested database version is handled by the browser as an open error; the code does not implement automatic downgrade.

## Backward compatibility and old records

### Optional invoice-item quantity

`InvoiceItem.quantity` is optional in the current TypeScript type because historical invoice item records can lack it. No `DB_VERSION` bump, cursor update, or data backfill was added when quantity was introduced. Compatibility is handled at read/use boundaries:

- `ItemRow` renders `item.quantity ?? 0`.
- `setItemQuantity` treats an undefined current quantity as zero and writes a number when it changes.
- `buildInvoicePayload` emits `quantity: Math.max(0, i.quantity ?? 0)`.

Thus, merely reading an old invoice does not persist a new `quantity` property. The property is written the next time a quantity-changing operation modifies that row; unrelated row edits preserve the original object fields and do not forcibly add quantity.

### Settings defaults

If the `lan` record is missing or its `value` lacks fields, `SettingsRepository.getLan()` overlays any available stored value on `DEFAULT_LAN_SETTINGS`. This is a read-time default, not a migration write.

### Other records

Current TypeScript interfaces describe expected shapes, but the application does not run a general migration/validator over all old records. Apart from the explicit read-time fallbacks above and IndexedDB's key/index constraints, compatibility for arbitrary malformed records is not guaranteed by code.

## Adding a future schema version

This section documents the current implementation pattern and is not an implemented migration framework. A future schema change would need to:

1. Increment `DB_VERSION` in `src/core/storage/db.ts`.
2. Add idempotent upgrade logic in `onupgradeneeded` for the intended version transition while preserving existing stores/data.
3. Consider how pre-existing stores and indexes are detected and repaired (current code only creates indexes alongside newly created stores).
4. Add tests that open the prior schema, seed representative records, upgrade, and assert both preservation and the new schema/data behavior.
5. Update this file and `database-schema.md` from the implemented result.

No implementation is currently present for a migration framework, rollback, downgrade, database backup/export, or repair of arbitrary corrupt records.

## Migration flow

```mermaid
flowchart TD
  A[Application calls openAppDb] --> B[indexedDB.open name and requested version 2]
  B --> C{Upgrade needed?}
  C -- No --> D[Existing database opens]
  C -- Yes / fresh database --> E[Version-change transaction]
  E --> F{Each store already exists?}
  F -- No --> G[Create store and its configured indexes]
  F -- Yes --> H[Preserve store; no index repair branch]
  G --> I[Upgrade transaction completes]
  H --> I
  I --> D
  B -->|blocked, unavailable, or request error| J[Promise rejects]
  D --> K[Repository operations continue on current schema]
```

Old `quantity` values are not upgraded in this flow; fallback occurs at application read/use boundaries.

## Source references

- Current schema/open code: `src/core/storage/db.ts` (`DB_VERSION`, `openAppDb`).
- Version-1 and version-2 source history: commits `591aefb` and `abf6ef9` in this repository history.
- Upgrade preservation test: `src/core/storage/invoiceImages.test.ts` (`upgrade from version one`).
- Optional `quantity` type and creation/fallback behavior: `src/core/models.ts`, `src/core/invoice/invoiceOps.ts`, `src/ui/ItemRow.tsx`, and `src/core/api/serverApi.ts`.
