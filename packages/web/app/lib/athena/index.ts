/**
 * Athena CRUD operations module
 * 
 * This module provides reusable functions for performing CRUD operations
 * on Iceberg tables via Athena.
 * 
 * Usage:
 * ```typescript
 * import { insertRow, deleteRows } from "@/lib/athena";
 * import { verifyAccessToken, getAccessToken } from "@/lib/athena/auth";
 * 
 * // In your API route:
 * const accessToken = getAccessToken(request.headers.get("authorization"));
 * if (!accessToken) {
 *   return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
 * }
 * 
 * const authError = await verifyAccessToken(accessToken);
 * if (authError) return authError;
 * 
 * const result = await insertRow({
 *   tableName: "questions",
 *   data: { question: "What is...", answer: "..." },
 *   generateId: generateQuestionId,
 *   addComputedFields: addQuestionComputedFields,
 * });
 * ```
 */

export * from "./auth";
export * from "./query";
export * from "./crud";
export * from "./utils";
// Types and join query builders are now exported from @BUDDY/lib
// Re-export for backward compatibility
export type * from "@BUDDY/lib/types";
export * from "@BUDDY/lib";

