# Schema Sync Guide

This guide explains how to create and sync schemas with the Glue Data Catalog.

## Overview

The schema sync process:
1. **Define schema** - Create a JSON schema file in `schemas/`
2. **Generate types** - Automatically generate TypeScript types
3. **Sync to Glue** - Create/update Iceberg tables in Glue Data Catalog

## Creating a New Schema

### 1. Create Schema File

Create a new file in `schemas/` directory following the naming convention:
- `{table-name}-schema.json`

Example: `schemas/products-schema.json`

```json
{
  "tableName": "products",
  "databaseName": "buddysystem",
  "description": "Product catalog data",
  "columns": [
    {
      "name": "id",
      "type": "string",
      "nullable": false,
      "comment": "Unique product ID"
    },
    {
      "name": "name",
      "type": "string",
      "nullable": false,
      "comment": "Product name"
    },
    {
      "name": "price",
      "type": "double",
      "nullable": true,
      "comment": "Product price"
    },
    {
      "name": "created_at",
      "type": "timestamp",
      "nullable": true,
      "comment": "Creation timestamp"
    },
    {
      "name": "year",
      "type": "int",
      "nullable": true,
      "comment": "Partition: year"
    },
    {
      "name": "month",
      "type": "int",
      "nullable": true,
      "comment": "Partition: month"
    },
    {
      "name": "day",
      "type": "int",
      "nullable": true,
      "comment": "Partition: day"
    }
  ],
  "partitionKeys": [
    {
      "name": "year",
      "type": "int",
      "comment": "Partition by year"
    },
    {
      "name": "month",
      "type": "int",
      "comment": "Partition by month"
    },
    {
      "name": "day",
      "type": "int",
      "comment": "Partition by day"
    }
  ],
  "tableProperties": {
    "classification": "parquet",
    "compressionType": "snappy"
  }
}
```

### 2. Schema Requirements

- **Primary Key**: All tables must have an `id` field (string, not nullable)
- **Partitioning**: Common partitions are `year`, `month`, `day` (all int, nullable)
- **Timestamps**: Use `timestamp` type for date/time fields
- **Naming**: Use snake_case for table and column names

### 3. Sync Schema to Glue

Run the sync script:

```bash
# Sync a single schema
npm run sync-schema products

# Or use the full command
npx tsx scripts/sync-schema.ts products

# Sync all schemas
npm run sync-schema:all
```

This will:
1. ✅ Generate TypeScript types in `packages/web/app/lib/athena/types.ts`
2. ✅ Create Iceberg table in Glue Data Catalog via Athena DDL
3. ✅ Set up table location in S3: `s3://bucket/processed/{table-name}/`

## Using the Types

After syncing, you can use the generated types in your code:

```typescript
import type { ProductsInsert, Products } from "../../../lib/athena/types";
import { insertRow } from "../../../lib/athena";

// Type-safe insert
const result = await insertRow({
  tableName: "products",
  data: {
    name: "Widget",
    price: 29.99,
  } as ProductsInsert,
  generateId: (data) => `product-${Date.now()}`,
  addComputedFields: () => ({
    created_at: new Date(),
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    day: new Date().getDate(),
  }),
});
```

## Schema Sync Commands

```bash
# Sync single schema (generates types + creates table)
npm run sync-schema <table-name>

# Sync all schemas
npm run sync-schema:all

# Only generate TypeScript types (no table creation)
npm run sync-schema:types

# Only create tables (no type generation)
npx tsx scripts/sync-schema.ts --all --tables-only
```

## Workflow

### Adding a New Table

1. **Create schema file**: `schemas/my-table-schema.json`
2. **Sync to Glue**: `npm run sync-schema my-table`
3. **Use in code**: Import types and use `insertRow` with the new table

### Updating an Existing Schema

1. **Edit schema file**: Update `schemas/{table}-schema.json`
2. **Regenerate types**: `npm run sync-schema:types`
3. **Update table** (if needed): Use Athena ALTER TABLE commands

Note: Iceberg tables support schema evolution, but you may need to use `ALTER TABLE` commands for some changes.

## Schema File Structure

```json
{
  "tableName": "string",           // Required: Table name (snake_case)
  "databaseName": "string",        // Required: Database name
  "description": "string",         // Optional: Table description
  "columns": [                     // Required: Column definitions
    {
      "name": "string",            // Column name (snake_case)
      "type": "string",            // Type: string, int, double, timestamp, etc.
      "nullable": boolean,          // Whether column can be null
      "comment": "string"          // Optional: Column comment
    }
  ],
  "partitionKeys": [               // Optional: Partition columns
    {
      "name": "string",
      "type": "string",
      "comment": "string"
    }
  ],
  "tableProperties": {             // Optional: Table properties
    "classification": "parquet",
    "compressionType": "snappy"
  }
}
```

## Type Mapping

Schema types map to TypeScript/Athena types:

| Schema Type | TypeScript | Athena |
|------------|------------|--------|
| `string` | `string` | `string` |
| `int` | `number` | `int` |
| `bigint` | `number` | `bigint` |
| `double` | `number` | `double` |
| `boolean` | `boolean` | `boolean` |
| `timestamp` | `Date` | `timestamp` |
| `date` | `Date` | `date` |

## Troubleshooting

### Table Already Exists

If a table already exists and you want to recreate it:

```sql
-- In Athena console
DROP TABLE buddysystem.table_name;
```

Then run the sync script again.

### Types Not Updating

If TypeScript types aren't updating:

```bash
# Regenerate types
npm run sync-schema:types

# Restart TypeScript server in your IDE
```

### Schema Validation Errors

Make sure:
- All required fields are present
- `id` field exists and is not nullable
- Column names use snake_case
- Types are valid (see Type Mapping above)

## Best Practices

1. **Always use `id` as primary key** - All tables should have an `id` field
2. **Include partition columns** - Use `year`, `month`, `day` for time-based partitioning
3. **Add comments** - Document your columns for better maintainability
4. **Sync after changes** - Run sync script after modifying schemas
5. **Version control** - Commit schema files to git for team collaboration

