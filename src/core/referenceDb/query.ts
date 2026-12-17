/** Restrict the exposed reference API to a single read-only SELECT statement. */
export function boundedSelect(sqlInput: string): string {
  const sql = sqlInput.trim();
  if (!/^select\b/i.test(sql) || /;\s*\S/.test(sql) || /\b(insert|update|delete|replace|drop|alter|create|attach|detach|pragma|vacuum|reindex|analyze)\b/i.test(sql)) {
    throw new Error("فقط یک دستور SELECT فقط‌خواندنی قابل اجراست.");
  }
  return `SELECT * FROM (${sql.replace(/;\s*$/, "")}) LIMIT 200`;
}
