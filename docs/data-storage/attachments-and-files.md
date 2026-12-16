# Attachments and Files

## Where image bytes are stored

Invoice images are stored as `InvoiceImage` records in the IndexedDB object store `invoiceImages`. The `blob` property contains the selected browser `File` object directly; `File` inherits from `Blob` and is supported by IndexedDB structured cloning. The application does not convert image files to Base64, persist an `ArrayBuffer`, write them to Cache Storage, or upload them as part of invoice sending.

The record also stores metadata:

| Field | Source / meaning |
|---|---|
| `id` | `newId("image")` |
| `invoice_id` | Route/page invoice identifier |
| `blob` | Original selected `File` bytes |
| `created_at` | `Date.now()` when the record is assembled |
| `mime_type` | `file.type` |
| `size` | `file.size` in bytes |
| `file_name` | `file.name`, or `null` when empty |

## Add and read flow

1. `InvoiceGalleryPage` receives images either through a camera-capture file input or a multi-file input. These are browser file-picker inputs; the application does not keep a camera stream or source photo in an app-owned file cache.
2. Each file is accepted only when its MIME type begins with `image/`, its size is nonzero, and its individual size is no greater than `20 * 1024 * 1024` bytes (20 MiB; the UI error text calls this “20 MB”).
3. The gallery constructs an `InvoiceImage` record and calls `InvoiceImageRepository.add()`.
4. The repository opens a read-write transaction over `invoices` and `invoiceImages`, verifies the referenced invoice exists, and adds the image. If the invoice is absent, it aborts the transaction. Duplicate primary keys and storage/quota failures reject the transaction.
5. `listByInvoice()` reads through the `invoice_id` index and sorts in JavaScript by `created_at`, then `id`. `get()` reads by image ID; `countByInvoice()` uses the `invoice_id` index.

The 20 MiB check is per file. The code does not define an aggregate gallery quota or an application-level total-image limit. Actual storage capacity is controlled by the browser and origin quota.

## Permanent rotation

The gallery's clockwise and counterclockwise controls decode the stored Blob with `createImageBitmap(blob, { imageOrientation: "from-image" })`, so browser-supported EXIF Orientation is applied during decode. The app then rotates the decoded pixels on a canvas and encodes a fresh PNG. This makes the displayed pixel orientation self-contained and removes dependence on old EXIF metadata. PNG is used for rotated JPEGs and other supported formats to avoid cumulative lossy JPEG re-encoding across repeated quarter-turns; the record's `mime_type` and `size` are updated to match the new Blob.

Only after decoding and encoding succeed does `InvoiceImageRepository.update()` replace the existing record in a single read-write transaction. The same image ID, invoice ID, filename, and creation timestamp are retained. The transaction checks that the row still exists before writing, so it cannot silently create a new image record. A processing/encoding/storage error leaves the previous Blob in place. There is no versioned copy or rotation history.

No OCR reader currently consumes invoice-image records in the application source. If OCR is added through the gallery's stored-image repository, it will receive the replacement Blob on subsequent reads.

## Display and temporary URLs

For display, `InvoiceGalleryPage` creates an object URL with `URL.createObjectURL(image.blob)` for each loaded image. These URLs are view-time references, not durable identifiers; the effect cleanup calls `URL.revokeObjectURL()` for URLs it created. The persisted data remains the IndexedDB Blob. The page tracks the gallery's summed `size` fields for display.

The settings storage dashboard estimates the IndexedDB record footprint and separately totals Blob sizes in `invoiceImages`. That image figure is documented in the UI as a subset of the IndexedDB estimate, not an additional storage partition. The estimate is approximate and may be partial.

## Delete and failure behavior

- Deleting one image calls `InvoiceImageRepository.remove(id)`, which deletes only that object-store record. The gallery updates its current in-memory image list after success; on failure it displays an error message and keeps the other state intact.
- Deleting an invoice calls `InvoiceRepository.remove(id)`. It deletes the invoice and traverses the `invoice_id` index to delete its image records in the same read-write transaction. The embedded invoice items are removed with the invoice record.
- An invalid file, zero-byte file, oversized file, missing parent invoice, duplicate image key, quota error, or other IndexedDB error can prevent a given file from being saved. The gallery reports a validation/storage issue; previously saved files are processed independently in the loop and are not rolled back as a single batch.
- The gallery specifically recognizes `QuotaExceededError` and shows a storage-capacity message. It does not implement a retry queue, compression pipeline, or external object storage fallback.

## Other browser-managed files and caches

The PWA service worker caches app shell resources and eligible same-origin GET responses in Cache Storage. It excludes `/api/` requests, cross-origin requests, and non-GET requests. This is an offline resource cache, not an attachment store. Service-worker cache cleanup does not delete invoice images in IndexedDB.

No user file export, archive, download, cloud upload, or general attachment import/export feature was found in the current application flow.

## Source references

- Record definition and generated IDs: `src/core/models.ts` (`InvoiceImage`, `newId`).
- Store/index definitions: `src/core/storage/db.ts` (`invoiceImages`).
- Parent existence check, listing, counting, and deletion: `src/core/storage/repositories.ts` (`invoiceImages` repository).
- File validation, record construction, object URLs, and UI deletion: `src/pages/InvoiceGalleryPage.tsx` (`addFiles`, `removeImage`, `objectUrls` effect).
- Invoice-level image cascade: `src/core/storage/repositories.ts` (`invoices.remove`).
- Offline shell cache: `public/sw.js`.
