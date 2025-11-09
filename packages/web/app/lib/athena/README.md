# Athena CRUD Operations Module

This module provides reusable, type-safe functions for performing CRUD operations on Iceberg tables via Athena. Types are automatically generated from JSON schema files.

## Structure

- **`auth.ts`** - Authentication utilities (token extraction and verification)
- **`query.ts`** - Query execution utilities (execute queries and poll for results)
- **`crud.ts`** - CRUD operations (insert, delete, etc.) - works with any table
- **`utils.ts`** - SQL utility functions (escaping, formatting, etc.)
- **`types.ts`** - **AUTO-GENERATED** TypeScript types from schema files (now in `@BUDDY/lib/types`)
- **`index.ts`** - Main export file

## Generating Types

Types are automatically generated from JSON schema files in the `schemas/` directory:

```bash
npx tsx packages/web/app/lib/athena/generate-types.ts
```

This reads all `*-schema.json` files and generates TypeScript interfaces in `packages/lib/src/types.ts`. **Do not edit `types.ts` manually** - it will be overwritten. The types are exported from `@BUDDY/lib/types` for use across projects.

## Usage Examples

### Insert a Row (Any Table)

The `insertRow` function works with any table defined in your schemas:

```typescript
import { NextRequest, NextResponse } from "next/server";
import { 
  getAccessToken, 
  verifyAccessToken,
  insertRow,
} from "../../../lib/athena";
import type { Questions, Users, Answers } from "@BUDDY/lib/types";

export async function POST(request: NextRequest) {
  // Authenticate
  const accessToken = getAccessToken(request.headers.get("authorization"));
  if (!accessToken) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const authError = await verifyAccessToken(accessToken);
  if (authError) return authError;

  // Insert into questions table
  const questionResult = await insertRow({
    tableName: "questions",
    data: {
      question: "What is your favorite color?",
      answer: "Blue",
    } as Questions,
    generateId: (data) => {
      // TypeScript knows data is Questions
      return `q-${Date.now()}`;
    },
    addComputedFields: () => ({
      created_at: new Date(),
      processed_at: new Date(),
      processed_by: "api",
      status: "inserted",
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      day: new Date().getDate(),
    }),
  });

  // Insert into users table
  const userResult = await insertRow({
    tableName: "users",
    data: {
      email: "user@example.com",
      name: "John Doe",
    } as Users,
    generateId: (data) => {
      // TypeScript knows data is Users
      return `user-${data.email}`;
    },
    addComputedFields: () => ({
      created_at: new Date(),
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      day: new Date().getDate(),
    }),
  });

  // Insert into answers table
  const answerResult = await insertRow({
    tableName: "answers",
    data: {
      user_id: "user123",
      question_id: "q456",
      answer_text: "My answer",
    } as Answers,
    generateId: () => `answer-${Date.now()}`,
    addComputedFields: () => ({
      created_at: new Date(),
      year: new Date().getFullYear(),
      month: new Date().getMonth() + 1,
      day: new Date().getDate(),
    }),
  });

  return NextResponse.json({
    questionId: questionResult.id,
    userId: userResult.id,
    answerId: answerResult.id,
  });
}
```

### Delete Rows

```typescript
import { deleteRows } from "../../../lib/athena";

// Delete all rows from questions table
const result = await deleteRows({
  tableName: "questions",
});

// Delete specific rows
const result = await deleteRows({
  tableName: "questions",
  whereClause: "year = 2025 AND month = 1",
});
```

### Type-Safe Table Operations

All tables are available in the `TableTypes` and `TableInsertTypes` mappings:

```typescript
import type { 
  TableTypes,
  TableInsertTypes,
  Questions,
  Users,
  Answers,
  // ... etc
} from "@BUDDY/lib/types";

// Use the generic types
type AnyTable = TableTypes[keyof TableTypes];
type AnyInsert = TableInsertTypes[keyof TableInsertTypes];

// Type-safe table operations
function insertIntoTable<T extends keyof TableInsertTypes>(
  tableName: T,
  data: TableInsertTypes[T]
) {
  return insertRow({ tableName, data });
}

// Usage
const result = insertIntoTable("questions", {
  question: "What is...",
  answer: "...",
});
```

## TypeScript Types

All table types are automatically generated from your schema files. Import them for type safety:

```typescript
import type { 
  Questions, 
  Users,
  Answers,
  BuddyMatches,
  QuestionnaireResponses,
  SurveyQuestions,
} from "@BUDDY/lib/types";
```

The `insertRow` function is generic and will enforce the correct type based on the `tableName`:

```typescript
// TypeScript knows this must be Questions (auto-generated fields are optional)
const result = await insertRow({
  tableName: "questions",
  data: {
    question: "What is...", // Required
    answer: "...", // Optional
    // id, created_at, processed_at, etc. are optional - will be auto-generated
  },
});
```

## API Reference

### `insertRow<T>(options: InsertOptions<T>)`

Inserts a row into any Iceberg table with full TypeScript type safety.

**Options:**
- `tableName: T` - Name of the table (must be a key of `TableInsertTypes`)
- `databaseName?: string` - Database name (defaults to "buddysystem")
- `data: TableInsertTypes[T]` - Row data (typed based on table name)
- `generateId?: (data: TableInsertTypes[T]) => string` - Optional function to generate the `id` field (all tables use `id` as primary key)
- `addComputedFields?: (data: TableInsertTypes[T]) => Record<string, unknown>` - Optional function to add computed fields

**Returns:**
```typescript
{
  success: boolean;
  queryExecutionId?: string;
  message?: string;
  error?: string;
  details?: unknown;
  id?: string; // Generated ID if generateId was provided
}
```

### `deleteRows(options: DeleteOptions)`

Deletes rows from an Iceberg table.

**Options:**
- `tableName: string` - Name of the table
- `databaseName?: string` - Database name (defaults to "buddysystem")
- `whereClause?: string` - Optional WHERE clause (if omitted, deletes all rows)

**Returns:**
```typescript
{
  success: boolean;
  queryExecutionId?: string;
  message?: string;
  error?: string;
  details?: unknown;
}
```

### `executeQuery(queryString: string, options?)`

Executes an Athena query and waits for completion.

**Options:**
- `maxWaitTime?: number` - Maximum wait time in seconds (default: 60)
- `pollInterval?: number` - Poll interval in milliseconds (default: 2000)

### `getAccessToken(authHeader: string | null)`

Extracts access token from Authorization header.

### `verifyAccessToken(accessToken: string)`

Verifies Cognito access token. Returns `NextResponse` if invalid, `null` if valid.

## Adding New Tables

1. Create a new schema file: `schemas/my-table-schema.json`
2. Run the type generator: `npm run generate-types` (or `npx tsx packages/lib/src/generate-types.ts`)
3. Use the new types in your code:

```typescript
import type { MyTable } from "@BUDDY/lib/types";

const result = await insertRow({
  tableName: "my_table",
  data: { /* ... */ } as MyTable, // Auto-generated fields are optional
});
```

## Schema Requirements

- All tables must have an `id` field (string, not nullable) as the primary key
- Schema files must be named `{table-name}-schema.json`
- Schema files must follow the structure defined in existing schemas
