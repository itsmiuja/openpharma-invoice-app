# Entities and Relationships

## Entity responsibilities

### Company (`Company`)

A company is a locally managed distributor entry in `src/core/models.ts`. Its `id` is the primary key in `companies`; `code` is additionally unique through the IndexedDB `code` index. The UI creates IDs using `newId("co")`. A company can be referenced by zero or more invoices using each invoice's `company_id`.

The reference is logical only: IndexedDB has no foreign-key feature configured here. Removing a company deletes only its company record. Existing invoices are retained and their `company_id` values are not rewritten; the history and send UI handle a missing company by showing a deleted-company fallback and requiring a valid company for sending.

### Product (`Product`)

A product is a lookup entry `{ gtin, name_fa }` keyed by `gtin` in `products`. Invoice rows store a GTIN string rather than a product ID. The UI resolves a display name by matching the normalized row GTIN against a loaded product map. A product can match many invoice rows, but there is no persisted association, cascade, or enforcement between a product and an invoice item.

The repository exposes `replaceAll`, which clears and rewrites the product store in one read-write transaction. The current UI reads products for lookup, but does not currently run a LAN product-fetch-and-save flow. `HttpServerApi.getProducts()` exists as a network method; no current page calls it to persist returned products.

### Invoice (`Invoice`)

An invoice owns metadata plus an embedded array of zero or more `InvoiceItem` values. The invoice is the persistence unit for its items: item create, update, quantity change, reorder, and row removal produce an updated invoice, which is written through `InvoiceRepository.put`.

`company_id` is a logical reference to a company. No unique constraint exists on `invoice_number`. `InvoiceRepository.list()` sorts by descending `invoice_date`, then descending `created_at`; it does not rely on a database index for that order.

### Invoice item (`InvoiceItem`)

An item is an embedded value inside `Invoice.items`, not an independent object-store entity. Its `id` is used by the application to identify rows within an invoice. The `position` field represents row order; rows are reindexed after removal. New items get `quantity: 0`. `quantity` is optional in the TypeScript interface to accommodate old records that predate the field. It is not a foreign-key relationship to `Product`; the product lookup is by GTIN.

A barcode scan parses raw input into `gtin`, `exp`, and `lot` and passes those fields to item creation. The raw barcode text and parser UID are not stored by `ScanProcessor` as separate business fields.

### Invoice image (`InvoiceImage`)

An image record is stored in `invoiceImages` and has a logical `invoice_id` link to its parent invoice. The repository's `add` performs a read-write transaction over both `invoices` and `invoiceImages`, checks that the parent invoice exists, then adds the image. The invoice ID index supports listing and counting attachments.

Removing an individual image deletes only that image. Removing an invoice deletes the invoice record and all image records indexed by that invoice ID in a single read-write transaction. This is an application-level cascade, not a database foreign-key rule.

### Settings record

The settings store currently holds one record for the LAN connection under key `lan`. Theme and selected camera are not settings-store entities; they live in LocalStorage under separate keys. No other settings keys are written by the current repository implementation.

## Relationship diagram

```mermaid
erDiagram
  COMPANY ||--o{ INVOICE : "company_id (logical reference)"
  INVOICE ||--o{ INVOICE_ITEM : "embedded items array"
  INVOICE ||--o{ INVOICE_IMAGE : "invoice_id (repository-managed)"
  PRODUCT }o..o{ INVOICE_ITEM : "GTIN lookup only; no stored foreign key"
  SETTINGS_RECORD {
    string key PK
    object value
  }
  COMPANY {
    string id PK
    string code UK
    string name
  }
  INVOICE {
    string id PK
    string company_id
    string invoice_number
    string invoice_date
    string received_date
  }
  INVOICE_ITEM {
    string id
    string gtin
    string exp
    string lot
    number position
    number quantity "optional in legacy records"
  }
  PRODUCT {
    string gtin PK
    string name_fa
  }
  INVOICE_IMAGE {
    string id PK
    string invoice_id
    Blob blob
    number created_at
  }
```

Mermaid has no direct notation for an embedded array in an ER diagram, so `INVOICE_ITEM` is drawn as a conceptual child. It is not a separate IndexedDB store. Similarly, the product-to-item dotted association illustrates lookup behavior only; there is no stored key or enforced relation. The `||--o{` notation represents the intended domain shape, not a database-enforced constraint. In particular, company records may be deleted while invoices remain.

## Cardinality and integrity boundaries

| Relationship | Intended cardinality | What enforces or maintains it |
|---|---|---|
| Company to invoices | One company may be referenced by many invoices; an invoice has one `company_id` value | Application convention and non-unique invoice index only; company deletion does not cascade or block |
| Invoice to items | One invoice contains zero or many items | Embedded array in the invoice record; no standalone item rows |
| Invoice to images | One invoice may have zero or many images | `invoice_id` index; `InvoiceImageRepository.add` checks parent existence; `InvoiceRepository.remove` cascades in a transaction |
| Product to item | A product name can be looked up for many rows by GTIN | UI-side map lookup only; no persisted FK or cascade |
| Settings | Current implementation uses one LAN row | Fixed key `lan` written by `SettingsRepository`; the store itself allows other keys |

## Deletion consequences

- **Delete a company:** only the `companies` record is removed. Invoices remain. The UI recognizes unresolved company IDs and asks for a valid company before LAN sending.
- **Delete an invoice:** the `invoices` record and all associated `invoiceImages` records are deleted together by `InvoiceRepository.remove`. Its embedded items disappear with the invoice record.
- **Delete an invoice item:** the containing invoice is rewritten with the row omitted and remaining row positions reindexed.
- **Delete one image:** only its `invoiceImages` record is removed.
- **Delete a product:** there is no individual product-delete method in the interface. `replaceAll` can replace the catalog; invoice rows remain unchanged regardless.

## Source references

- Types: `src/core/models.ts`.
- Store definitions: `src/core/storage/db.ts`.
- Constraints, existence checks, and cascades: `src/core/storage/repositories.ts`.
- Embedded invoice-item operations: `src/core/invoice/invoiceOps.ts`.
- Scan field projection: `src/core/scan/scanProcessor.ts`.
- Company deletion UI and missing-company handling: `src/pages/CompaniesPage.tsx`, `src/pages/HistoryPage.tsx`.
