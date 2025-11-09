import { executeQuery } from "./query";
import { formatSqlValue } from "./utils";
import { createHash } from "crypto";
import type { TableInsertTypes } from "@BUDDY/lib/types";

export interface InsertOptions<T extends keyof TableInsertTypes = keyof TableInsertTypes> {
  databaseName?: string;
  tableName: T;
  data: TableInsertTypes[T];
  /**
   * Optional function to generate the primary key (id) from the data
   * If not provided, will auto-generate based on table type:
   * - users: from email
   * - questions: from question text
   * - answers: random UUID
   * - etc.
   */
  generateId?: (data: TableInsertTypes[T]) => string;
  /**
   * Optional function to add computed fields (e.g., timestamps, partitions)
   * If not provided, will auto-add: created_at, processed_at (if applicable), year, month, day
   */
  addComputedFields?: (data: TableInsertTypes[T]) => Record<string, unknown>;
}

export interface DeleteOptions {
  databaseName?: string;
  tableName: string;
  whereClause?: string; // e.g., "id = '123'" or "year = 2025"
}

/**
 * Auto-generate ID based on table type and data
 */
function autoGenerateId<T extends keyof TableInsertTypes>(
  tableName: T,
  data: TableInsertTypes[T]
): string {
  const rowData = data as unknown as Record<string, unknown>;
  
  switch (tableName) {
    case "users":
      if (rowData.email && typeof rowData.email === "string") {
        return generateUserId(rowData.email);
      }
      break;
    case "questions":
      if (rowData.question && typeof rowData.question === "string") {
        return generateQuestionId(rowData.question);
      }
      // Fallback if question is missing or not a string
      console.warn(`Warning: questions table - question field missing or invalid, generating random ID`);
      break;
    case "survey_questions":
      if (rowData.question && typeof rowData.question === "string") {
        return generateQuestionId(rowData.question);
      }
      // Fallback if question is missing or not a string
      console.warn(`Warning: survey_questions table - question field missing or invalid, generating random ID`);
      break;
    // For other tables, generate a random ID
    default:
      return createHash("sha256")
        .update(`${tableName}_${Date.now()}_${Math.random()}`)
        .digest("hex")
        .substring(0, 16);
  }
  
  // Fallback: random ID (if switch case didn't return)
  return createHash("sha256")
    .update(`${tableName}_${Date.now()}_${Math.random()}`)
    .digest("hex")
    .substring(0, 16);
}

/**
 * Auto-add computed fields based on table type
 */
function autoAddComputedFields<T extends keyof TableInsertTypes>(
  tableName: T
): Record<string, unknown> {
  const now = new Date();
  const baseFields = {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
  
  // Type assertion to allow string comparison
  const tableNameStr = tableName as string;
  
  switch (tableNameStr) {
    case "questions":
    case "survey_questions":
      return {
        ...baseFields,
        created_at: now,
        processed_at: now,
        processed_by: "api-insert",
        status: "inserted",
      };
    case "users":
      return {
        ...baseFields,
        created_at: now,
      };
    case "answers":
      return {
        ...baseFields,
        created_at: now,
      };
    case "buddy_matches":
      return {
        ...baseFields,
        created_at: now,
      };
    case "questionnaire_responses":
      return {
        ...baseFields,
        completed_at: now,
      };
    default:
      // For any other table types, just return base fields
      return baseFields;
  }
}

/**
 * Insert a row into any Iceberg table defined in types.ts
 * 
 * Works with any table: questions, users, answers, buddy_matches, questionnaire_responses
 * 
 * Auto-generates missing fields:
 * - `id`: Auto-generated based on table type (email for users, question text for questions, etc.)
 * - `created_at`, `processed_at`, etc.: Auto-added based on table type
 * - `year`, `month`, `day`: Auto-added for partitioning
 * 
 * @template T - Table name from TableInsertTypes (automatically inferred from tableName)
 * 
 * @example
 * ```typescript
 * // Insert into questions table - only need to provide question and answer
 * await insertRow({
 *   tableName: "questions",
 *   data: { question: "What is...", answer: "..." },
 *   // id, created_at, processed_at, year, month, day are auto-generated
 * });
 * 
 * // Insert into users table - only need to provide email
 * await insertRow({
 *   tableName: "users",
 *   data: { email: "user@example.com", name: "John" },
 *   // id, created_at, year, month, day are auto-generated
 * });
 * 
 * ```
 */
export async function insertRow<T extends keyof TableInsertTypes>(
  options: InsertOptions<T>
): Promise<{
  success: boolean;
  queryExecutionId?: string;
  message?: string;
  error?: string;
  details?: unknown;
  id?: string;
}> {
  const databaseName = options.databaseName || "buddysystem";
  const tableName = options.tableName;
  
  // Start with the provided data
  const rowData: Record<string, unknown> = { ...(options.data as unknown as Record<string, unknown>) };

  // Generate ID if not provided
  if (!rowData.id) {
    if (options.generateId) {
      rowData.id = options.generateId(options.data);
    } else {
      const generatedId = autoGenerateId(tableName, options.data);
      rowData.id = generatedId;
      console.log(`Generated ID for ${tableName}: ${generatedId}`);
    }
  }

  // Add computed fields if not provided
  const computedFields = options.addComputedFields 
    ? options.addComputedFields(options.data)
    : autoAddComputedFields(tableName);
  
  // Merge computed fields into rowData (only if not already present)
  const finalRowData: Record<string, unknown> = { ...rowData };
  for (const [key, value] of Object.entries(computedFields)) {
    if (!(key in finalRowData)) {
      finalRowData[key] = value;
    }
  }

  // Extract column names and values
  const columns = Object.keys(finalRowData);
  const values = columns.map(col => formatSqlValue(finalRowData[col] as unknown));

  // Build INSERT query
  const insertQuery = `INSERT INTO ${databaseName}.${tableName} (${columns.join(", ")}) VALUES (${values.join(", ")})`;

  console.log(`Inserting into ${tableName} with ID: ${finalRowData.id}`);
  console.log(`Columns: ${columns.join(", ")}`);

  const result = await executeQuery(insertQuery);

  // Always include generated ID in result if available
  const generatedId = finalRowData.id as string;
  if (generatedId) {
    return {
      ...result,
      id: generatedId,
    };
  }

  // If ID is missing, log warning
  console.warn(`Warning: No ID generated for ${tableName}. Data:`, Object.keys(finalRowData));

  return result;
}

/**
 * Delete rows from an Iceberg table
 * If whereClause is not provided, deletes all rows
 */
export async function deleteRows(options: DeleteOptions): Promise<{
  success: boolean;
  queryExecutionId?: string;
  message?: string;
  error?: string;
  details?: unknown;
}> {
  const databaseName = options.databaseName || "buddysystem";
  const tableName = options.tableName;
  
  let deleteQuery = `DELETE FROM ${databaseName}.${tableName}`;
  
  if (options.whereClause) {
    deleteQuery += ` WHERE ${options.whereClause}`;
  }

  return executeQuery(deleteQuery);
}

/**
 * Helper function to generate question ID from question text
 */
export function generateQuestionId(question: string): string {
  return createHash("sha256")
    .update(question.toLowerCase().trim())
    .digest("hex")
    .substring(0, 16);
}

/**
 * Helper function to add timestamp and partition fields for questions table
 */
export function addQuestionComputedFields(): Record<string, unknown> {
  const now = new Date();
  return {
    created_at: now,
    processed_at: now,
    processed_by: "api-insert",
    status: "inserted",
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

/**
 * Helper function to generate user ID from email
 */
export function generateUserId(email: string): string {
  return createHash("sha256")
    .update(email.toLowerCase().trim())
    .digest("hex")
    .substring(0, 16);
}

/**
 * Helper function to add timestamp and partition fields for users table
 */
export function addUserComputedFields(): Record<string, unknown> {
  const now = new Date();
  return {
    created_at: now,
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

