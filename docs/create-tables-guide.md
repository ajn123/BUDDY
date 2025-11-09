# Easy Table Creation Guide

Creating Athena tables is now super simple - just add a schema JSON file!

## How It Works

The infrastructure automatically creates Athena tables from schema JSON files in the `schemas/` directory.

## Creating a New Table

### Step 1: Create Schema JSON File

Create a file in `schemas/` directory: `your-table-schema.json`

```json
{
  "tableName": "your_table",
  "databaseName": "buddysystem",
  "description": "Description of your table",
  "columns": [
    {
      "name": "id",
      "type": "string",
      "nullable": false,
      "comment": "Primary key"
    },
    {
      "name": "name",
      "type": "string",
      "nullable": true,
      "comment": "Name field"
    },
    {
      "name": "created_at",
      "type": "timestamp",
      "nullable": false,
      "comment": "Creation timestamp"
    },
    {
      "name": "year",
      "type": "int",
      "nullable": false,
      "comment": "Partition: year"
    },
    {
      "name": "month",
      "type": "int",
      "nullable": false,
      "comment": "Partition: month"
    },
    {
      "name": "day",
      "type": "int",
      "nullable": false,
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

### Step 2: Deploy

```bash
sst deploy
```

That's it! The infrastructure will automatically:
- ✅ Create Parquet table: `buddysystem.your_table`
- ✅ Create JSON table: `buddysystem.your_table_json` (for CTAS conversion)
- ✅ Enable partition projection (no MSCK REPAIR needed!)
- ✅ Configure proper S3 locations

## What Gets Created

For each schema file, two tables are created:

1. **Parquet Table** (`your_table`)
   - Location: `s3://bucket/processed/your_table/`
   - Format: Parquet (fast queries)
   - Partition projection enabled

2. **JSON Table** (`your_table_json`)
   - Location: `s3://bucket/raw/your_table/`
   - Format: JSON (for CTAS conversion)
   - Partition projection enabled

## Column Types

Supported types:
- `string` → STRING
- `int` → INT
- `timestamp` → TIMESTAMP (Parquet) or STRING (JSON)
- `boolean` → BOOLEAN
- `double` → DOUBLE
- `long` → BIGINT

## Partition Keys

If you include `year`, `month`, `day` in partitionKeys:
- ✅ Partition projection is automatically configured
- ✅ No `MSCK REPAIR TABLE` needed
- ✅ Fast queries with partition filters

## Examples

### Simple Table (No Partitions)

```json
{
  "tableName": "simple_table",
  "databaseName": "buddysystem",
  "description": "Simple table without partitions",
  "columns": [
    { "name": "id", "type": "string", "nullable": false, "comment": "ID" },
    { "name": "data", "type": "string", "nullable": true, "comment": "Data" }
  ],
  "partitionKeys": [],
  "tableProperties": {
    "classification": "parquet"
  }
}
```

### Partitioned Table

```json
{
  "tableName": "events",
  "databaseName": "buddysystem",
  "description": "Event log table",
  "columns": [
    { "name": "event_id", "type": "string", "nullable": false, "comment": "Event ID" },
    { "name": "event_type", "type": "string", "nullable": false, "comment": "Type" },
    { "name": "timestamp", "type": "timestamp", "nullable": false, "comment": "When" },
    { "name": "year", "type": "int", "nullable": false, "comment": "Partition: year" },
    { "name": "month", "type": "int", "nullable": false, "comment": "Partition: month" },
    { "name": "day", "type": "int", "nullable": false, "comment": "Partition: day" }
  ],
  "partitionKeys": [
    { "name": "year", "type": "int", "comment": "Partition by year" },
    { "name": "month", "type": "int", "comment": "Partition by month" },
    { "name": "day", "type": "int", "comment": "Partition by day" }
  ],
  "tableProperties": {
    "classification": "parquet",
    "compressionType": "snappy"
  }
}
```

## Manual Table Creation

If you want to create a table manually (not auto-created):

```typescript
import { createAthenaTable } from "./infra/create-athena-table";

// Create just a Parquet table
const myTable = createAthenaTable("my-schema.json", athenaDatabase, {
  format: "parquet",
  enablePartitionProjection: true
});

// Create just a JSON table
const myJsonTable = createAthenaTable("my-schema.json", athenaDatabase, {
  format: "json"
});
```

## Querying Tables

Once deployed, query in Athena:

```sql
-- Query Parquet table (fast)
SELECT * FROM buddysystem.your_table
WHERE year = 2024 AND month = 11;

-- Query JSON table (for conversion)
SELECT * FROM buddysystem.your_table_json
WHERE year = 2024 AND month = 11;

-- Convert JSON to Parquet
INSERT INTO buddysystem.your_table
SELECT * FROM buddysystem.your_table_json
WHERE year = 2024 AND month = 11 AND day = 8;
```

## Tips

1. **Naming**: Schema files should be named `{table-name}-schema.json`
2. **Partitions**: Include `year`, `month`, `day` columns if you want time-based partitioning
3. **Types**: Use `timestamp` for dates (converted automatically for JSON)
4. **Nullable**: Set `nullable: false` for required fields

