# @BUDDY/lib

Shared TypeScript types and utilities for the BUDDY project. This package can be used across multiple projects in the monorepo.

## Installation

This package is part of the npm workspace. It's automatically available to other packages via:

```typescript
import { ... } from "@BUDDY/lib";
```

## Contents

- **Types**: Auto-generated TypeScript interfaces from database schemas
- **Join Query Builders**: Functions to build SQL JOIN queries for Athena

## Types

### Importing Types

```typescript
import type { 
  Questions, 
  Users, 
  Answers,
  BuddyMatches,
  QuestionnaireResponses,
  SurveyQuestions,
  TableTypes,
  TableType
} from "@BUDDY/lib/types";
```

### Using Table Types

```typescript
import type { Questions, Users, TableType } from "@BUDDY/lib/types";

// Use specific table type
const question: Questions = {
  question: "What is your favorite color?",
  answer: "Blue",
  // id, created_at, etc. are optional (auto-generated)
};

// Use generic table type
function insertData<T extends keyof TableTypes>(
  tableName: T,
  data: TableType<T>
) {
  // TypeScript knows the correct type based on tableName
  console.log(`Inserting into ${tableName}:`, data);
}

insertData("questions", { question: "..." }); // ✅ Type-safe
insertData("users", { email: "..." }); // ✅ Type-safe
```

### Table Type Mapping

```typescript
import type { TableTypes } from "@BUDDY/lib/types";

// TableTypes maps table names to their interfaces
type QuestionsType = TableTypes["questions"]; // Questions
type UsersType = TableTypes["users"]; // Users
type AnswersType = TableTypes["answers"]; // Answers
```

## Join Query Builders

The join query builders generate SQL query strings for joining tables in Athena. They don't execute queries - you need to pass the generated query to your query execution function.

### Basic Usage

```typescript
import { 
  buildAnswersWithDetailsQuery,
  buildUserAnswersQuery,
  buildQuestionsWithAnswerCountsQuery,
  buildBuddyMatchesWithUsersQuery,
  buildJoinQuery
} from "@BUDDY/lib";
import { executeQuery } from "@/lib/athena"; // Your query executor

// Build a query
const query = buildAnswersWithDetailsQuery({
  whereClause: "a.user_id = 'user123' AND a.year = 2025",
  limit: 10
});

// Execute it
const result = await executeQuery(query);
```

### Examples

#### 1. Get Answers with Question and User Details

```typescript
import { buildAnswersWithDetailsQuery } from "@BUDDY/lib";
import { executeQuery } from "@/lib/athena";

// Build query to get answers with joined question and user data
const query = buildAnswersWithDetailsQuery({
  whereClause: "a.user_id = 'user123' AND a.year = 2025 AND a.month = 11",
  orderBy: "a.created_at DESC",
  limit: 50
});

// Generated SQL:
// SELECT 
//   a.id as answer_id,
//   a.answer_text,
//   a.answer_value,
//   a.question_id,
//   q.question as question_text,
//   a.user_id,
//   u.email as user_email,
//   u.name as user_name,
//   a.created_at
// FROM buddysystem.answers a
// LEFT JOIN buddysystem.questions q ON a.question_id = q.id
// LEFT JOIN buddysystem.users u ON a.user_id = u.id
// WHERE a.user_id = 'user123' AND a.year = 2025 AND a.month = 11
// ORDER BY a.created_at DESC
// LIMIT 50

const result = await executeQuery(query);
```

#### 2. Get Questions with Answer Counts

```typescript
import { buildQuestionsWithAnswerCountsQuery } from "@BUDDY/lib";
import { executeQuery } from "@/lib/athena";

const query = buildQuestionsWithAnswerCountsQuery({
  whereClause: "q.year = 2025",
  orderBy: "answer_count DESC",
  limit: 20
});

// Generated SQL:
// SELECT 
//   q.id as question_id,
//   q.question,
//   q.answer as default_answer,
//   q.created_at,
//   COUNT(a.id) as answer_count
// FROM buddysystem.questions q
// LEFT JOIN buddysystem.answers a ON q.id = a.question_id
// WHERE q.year = 2025
// GROUP BY q.id, q.question, q.answer, q.created_at
// ORDER BY answer_count DESC
// LIMIT 20

const result = await executeQuery(query);
```

#### 3. Get User's Answers with Question Details

```typescript
import { buildUserAnswersQuery } from "@BUDDY/lib";
import { executeQuery } from "@/lib/athena";

const userId = "user123";
const query = buildUserAnswersQuery(userId, {
  whereClause: "a.year = 2025 AND a.month = 11",
  limit: 50
});

// Generated SQL:
// SELECT 
//   a.id as answer_id,
//   a.answer_text,
//   a.answer_value,
//   a.created_at as answered_at,
//   q.id as question_id,
//   q.question,
//   q.answer as default_answer
// FROM buddysystem.answers a
// INNER JOIN buddysystem.questions q ON a.question_id = q.id
// WHERE a.user_id = 'user123' AND a.year = 2025 AND a.month = 11
// ORDER BY a.created_at DESC
// LIMIT 50

const result = await executeQuery(query);
```

#### 4. Get Buddy Matches with User Details

```typescript
import { buildBuddyMatchesWithUsersQuery } from "@BUDDY/lib";
import { executeQuery } from "@/lib/athena";

const query = buildBuddyMatchesWithUsersQuery({
  whereClause: "bm.status = 'active' AND bm.year = 2025",
  orderBy: "bm.match_score DESC",
  limit: 10
});

// Generated SQL:
// SELECT 
//   bm.id as match_id,
//   bm.match_score,
//   bm.status,
//   bm.week_start,
//   bm.week_end,
//   bm.created_at,
//   u1.id as user1_id,
//   u1.email as user1_email,
//   u1.name as user1_name,
//   u2.id as user2_id,
//   u2.email as user2_email,
//   u2.name as user2_name
// FROM buddysystem.buddy_matches bm
// INNER JOIN buddysystem.users u1 ON bm.user1_id = u1.id
// INNER JOIN buddysystem.users u2 ON bm.user2_id = u2.id
// WHERE bm.status = 'active' AND bm.year = 2025
// ORDER BY bm.match_score DESC
// LIMIT 10

const result = await executeQuery(query);
```

#### 5. Custom JOIN Query Builder

For more complex joins, use the generic `buildJoinQuery` function:

```typescript
import { buildJoinQuery, type JoinClause } from "@BUDDY/lib";
import { executeQuery } from "@/lib/athena";

const query = buildJoinQuery({
  select: [
    "a.id as answer_id",
    "a.answer_text",
    "q.question",
    "u.email as user_email",
    "u.name as user_name"
  ],
  from: { table: "answers", alias: "a" },
  joins: [
    { 
      type: "LEFT", 
      table: "questions", 
      alias: "q", 
      on: "a.question_id = q.id" 
    },
    { 
      type: "LEFT", 
      table: "users", 
      alias: "u", 
      on: "a.user_id = u.id" 
    }
  ],
  where: "a.year = 2025 AND a.month = 11",
  orderBy: "a.created_at DESC",
  limit: 100
});

// Generated SQL:
// SELECT a.id as answer_id, a.answer_text, q.question, u.email as user_email, u.name as user_name
// FROM buddysystem.answers a
// LEFT JOIN buddysystem.questions q ON a.question_id = q.id
// LEFT JOIN buddysystem.users u ON a.user_id = u.id
// WHERE a.year = 2025 AND a.month = 11
// ORDER BY a.created_at DESC
// LIMIT 100

const result = await executeQuery(query);
```

### Join Options

All query builder functions accept a `JoinOptions` object:

```typescript
interface JoinOptions {
  databaseName?: string;  // Default: "buddysystem"
  whereClause?: string;   // SQL WHERE clause (without "WHERE")
  limit?: number;         // LIMIT clause
  orderBy?: string;       // ORDER BY clause (without "ORDER BY")
}
```

### SQL Injection Prevention

The query builders handle basic SQL escaping for user IDs:

```typescript
// Single quotes in userId are automatically escaped
const userId = "user'123"; // Will become "user''123" in SQL
const query = buildUserAnswersQuery(userId);
```

**Important**: For other user-provided values in `whereClause`, you should escape them yourself or use parameterized queries if your query executor supports them.

## Performance Tips

1. **Always filter on partition columns** when possible:
   ```typescript
   buildAnswersWithDetailsQuery({
     whereClause: "a.year = 2025 AND a.month = 11 AND a.day = 9"
   });
   ```

2. **Use INNER JOIN** when you need matching rows (faster):
   ```typescript
   // INNER JOIN only returns rows where both tables have matches
   ```

3. **Use LEFT JOIN** when you want all rows from the left table:
   ```typescript
   // LEFT JOIN returns all rows from left table, even if no match in right table
   ```

4. **Add LIMIT** for large result sets:
   ```typescript
   buildAnswersWithDetailsQuery({ limit: 100 });
   ```

5. **Use ORDER BY** to control result ordering:
   ```typescript
   buildAnswersWithDetailsQuery({ 
     orderBy: "a.created_at DESC" 
   });
   ```

## Generating Types

Types are auto-generated from JSON schema files. To regenerate:

```bash
npm run generate-types
```

This reads all `*-schema.json` files from the `schemas/` directory and generates TypeScript interfaces in `src/types.ts`.

**Do not edit `src/types.ts` manually** - it will be overwritten.

## Adding New Tables

1. Create a schema file: `schemas/my-table-schema.json`
2. Run type generation: `npm run generate-types`
3. Use the new types:
   ```typescript
   import type { MyTable } from "@BUDDY/lib/types";
   ```

## API Reference

### Types

- `TableTypes` - Mapping of table names to their TypeScript interfaces
- `TableType<T>` - Get the type for a specific table
- `Questions`, `Users`, `Answers`, etc. - Individual table interfaces

### Join Query Builders

- `buildAnswersWithDetailsQuery(options?)` - Answers with questions and users
- `buildQuestionsWithAnswerCountsQuery(options?)` - Questions with answer counts
- `buildUserAnswersQuery(userId, options?)` - User's answers with questions
- `buildBuddyMatchesWithUsersQuery(options?)` - Matches with user details
- `buildJoinQuery(options)` - Generic JOIN query builder

## License

Part of the BUDDY project.

