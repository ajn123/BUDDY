/**
 * Helper functions for building JOIN queries in Athena
 * 
 * These functions generate SQL query strings for joining tables.
 * They don't execute queries - use with your query execution function.
 * 
 * Performance Tips:
 * - Always filter on partition columns (year, month, day) when possible
 * - Use INNER JOIN for required relationships
 * - Use LEFT JOIN when you want all rows from the left table
 * - Iceberg tables support efficient joins via metadata
 */

export interface JoinOptions {
  databaseName?: string;
  whereClause?: string;
  limit?: number;
  orderBy?: string;
}

/**
 * Build query to join answers with questions and users
 * Returns answers with question text and user email
 * 
 * @example
 * ```typescript
 * const query = buildAnswersWithDetailsQuery({
 *   whereClause: "a.user_id = 'user123'",
 *   limit: 10
 * });
 * const result = await executeQuery(query);
 * ```
 */
export function buildAnswersWithDetailsQuery(
  options: JoinOptions = {}
): string {
  const databaseName = options.databaseName || "buddysystem";
  
  let query = `
    SELECT 
      a.id as answer_id,
      a.answer_text,
      a.answer_value,
      a.question_id,
      q.question as question_text,
      a.user_id,
      u.email as user_email,
      u.name as user_name,
      a.created_at
    FROM ${databaseName}.answers a
    LEFT JOIN ${databaseName}.questions q ON a.question_id = q.id
    LEFT JOIN ${databaseName}.users u ON a.user_id = u.id
  `;
  
  if (options.whereClause) {
    query += ` WHERE ${options.whereClause}`;
  }
  
  if (options.orderBy) {
    query += ` ORDER BY ${options.orderBy}`;
  } else {
    query += ` ORDER BY a.created_at DESC`;
  }
  
  if (options.limit) {
    query += ` LIMIT ${options.limit}`;
  }
  
  return query.trim();
}

/**
 * Build query to get all questions with their answer counts
 * 
 * @example
 * ```typescript
 * const query = buildQuestionsWithAnswerCountsQuery({
 *   whereClause: "q.year = 2025 AND q.month = 11",
 *   limit: 20
 * });
 * const result = await executeQuery(query);
 * ```
 */
export function buildQuestionsWithAnswerCountsQuery(
  options: JoinOptions = {}
): string {
  const databaseName = options.databaseName || "buddysystem";
  
  let query = `
    SELECT 
      q.id as question_id,
      q.question,
      q.answer as default_answer,
      q.created_at,
      COUNT(a.id) as answer_count
    FROM ${databaseName}.questions q
    LEFT JOIN ${databaseName}.answers a ON q.id = a.question_id
  `;
  
  if (options.whereClause) {
    query += ` WHERE ${options.whereClause}`;
  }
  
  query += ` GROUP BY q.id, q.question, q.answer, q.created_at`;
  
  if (options.orderBy) {
    query += ` ORDER BY ${options.orderBy}`;
  } else {
    query += ` ORDER BY answer_count DESC, q.created_at DESC`;
  }
  
  if (options.limit) {
    query += ` LIMIT ${options.limit}`;
  }
  
  return query.trim();
}

/**
 * Build query to get user's answers with question details
 * 
 * @example
 * ```typescript
 * const query = buildUserAnswersQuery('user123', {
 *   whereClause: "a.year = 2025 AND a.month = 11",
 *   limit: 50
 * });
 * const result = await executeQuery(query);
 * ```
 */
export function buildUserAnswersQuery(
  userId: string,
  options: JoinOptions = {}
): string {
  const databaseName = options.databaseName || "buddysystem";
  
  // Escape single quotes in userId to prevent SQL injection
  const escapedUserId = userId.replace(/'/g, "''");
  
  let query = `
    SELECT 
      a.id as answer_id,
      a.answer_text,
      a.answer_value,
      a.created_at as answered_at,
      q.id as question_id,
      q.question,
      q.answer as default_answer
    FROM ${databaseName}.answers a
    INNER JOIN ${databaseName}.questions q ON a.question_id = q.id
    WHERE a.user_id = '${escapedUserId}'
  `;
  
  if (options.whereClause) {
    query += ` AND ${options.whereClause}`;
  }
  
  if (options.orderBy) {
    query += ` ORDER BY ${options.orderBy}`;
  } else {
    query += ` ORDER BY a.created_at DESC`;
  }
  
  if (options.limit) {
    query += ` LIMIT ${options.limit}`;
  }
  
  return query.trim();
}

/**
 * Build query to get buddy matches with user details
 * 
 * @example
 * ```typescript
 * const query = buildBuddyMatchesWithUsersQuery({
 *   whereClause: "bm.status = 'active' AND bm.year = 2025",
 *   limit: 10
 * });
 * const result = await executeQuery(query);
 * ```
 */
export function buildBuddyMatchesWithUsersQuery(
  options: JoinOptions = {}
): string {
  const databaseName = options.databaseName || "buddysystem";
  
  let query = `
    SELECT 
      bm.id as match_id,
      bm.match_score,
      bm.status,
      bm.week_start,
      bm.week_end,
      bm.created_at,
      u1.id as user1_id,
      u1.email as user1_email,
      u1.name as user1_name,
      u2.id as user2_id,
      u2.email as user2_email,
      u2.name as user2_name
    FROM ${databaseName}.buddy_matches bm
    INNER JOIN ${databaseName}.users u1 ON bm.user1_id = u1.id
    INNER JOIN ${databaseName}.users u2 ON bm.user2_id = u2.id
  `;
  
  if (options.whereClause) {
    query += ` WHERE ${options.whereClause}`;
  }
  
  if (options.orderBy) {
    query += ` ORDER BY ${options.orderBy}`;
  } else {
    query += ` ORDER BY bm.created_at DESC`;
  }
  
  if (options.limit) {
    query += ` LIMIT ${options.limit}`;
  }
  
  return query.trim();
}

/**
 * Generic join helper - build custom JOIN queries
 * 
 * @example
 * ```typescript
 * const query = buildJoinQuery({
 *   select: ["a.id", "a.answer_text", "q.question"],
 *   from: { table: "answers", alias: "a" },
 *   joins: [
 *     { type: "LEFT", table: "questions", alias: "q", on: "a.question_id = q.id" }
 *   ],
 *   where: "a.user_id = 'user123'",
 *   limit: 10
 * });
 * const result = await executeQuery(query);
 * ```
 */
export interface JoinClause {
  type: "INNER" | "LEFT" | "RIGHT" | "FULL OUTER";
  table: string;
  alias: string;
  on: string;
}

export interface BuildJoinQueryOptions {
  databaseName?: string;
  select: string[];
  from: { table: string; alias: string };
  joins: JoinClause[];
  where?: string;
  groupBy?: string[];
  orderBy?: string;
  limit?: number;
}

export function buildJoinQuery(options: BuildJoinQueryOptions): string {
  const databaseName = options.databaseName || "buddysystem";
  
  let query = `SELECT ${options.select.join(", ")}\n`;
  query += `FROM ${databaseName}.${options.from.table} ${options.from.alias}\n`;
  
  for (const join of options.joins) {
    query += `${join.type} JOIN ${databaseName}.${join.table} ${join.alias} ON ${join.on}\n`;
  }
  
  if (options.where) {
    query += `WHERE ${options.where}\n`;
  }
  
  if (options.groupBy && options.groupBy.length > 0) {
    query += `GROUP BY ${options.groupBy.join(", ")}\n`;
  }
  
  if (options.orderBy) {
    query += `ORDER BY ${options.orderBy}\n`;
  }
  
  if (options.limit) {
    query += `LIMIT ${options.limit}\n`;
  }
  
  return query.trim();
}

