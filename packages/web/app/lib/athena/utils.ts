/**
 * SQL utility functions for Athena queries
 */

/**
 * Escape SQL string values to prevent SQL injection
 * Replaces single quotes with two single quotes (SQL standard escaping)
 */
export function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''").replace(/\n/g, " ").replace(/\r/g, "");
}

/**
 * Format timestamp for Athena (YYYY-MM-DD HH:MM:SS.fff)
 * Athena TIMESTAMP literal format: TIMESTAMP 'YYYY-MM-DD HH:MM:SS.fff'
 */
export function formatTimestamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  const milliseconds = String(date.getMilliseconds()).padStart(3, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
}

/**
 * Format a value for SQL based on its type
 */
export function formatSqlValue(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }
  if (typeof value === "string") {
    return `'${escapeSqlString(value)}'`;
  }
  if (typeof value === "number") {
    return String(value);
  }
  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }
  if (value instanceof Date) {
    return `TIMESTAMP '${formatTimestamp(value)}'`;
  }
  // Fallback: convert to string
  return `'${escapeSqlString(String(value))}'`;
}

