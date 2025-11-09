# Universal ETL Script

A single Python script that processes JSON files into Glue tables for **any schema**. Uses convention-based defaults with optional configuration overrides.

## Features

- ✅ **Works with any table** - Just pass the table name
- ✅ **Schema-driven** - Loads from Glue Data Catalog or JSON file
- ✅ **Convention-based** - Zero configuration needed for most cases
- ✅ **Flexible** - Optional ETL config in schema for customizations
- ✅ **Robust** - Handles empty files, missing fields, errors gracefully
- ✅ **Auto-deduplication** - Based on auto-detected primary key
- ✅ **Partition management** - Auto-generates year/month/day partitions

## Usage

### Basic Usage (Convention-Based)

```bash
python universal-etl.py \
  --JOB_NAME=process-users \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=users
```

**What happens automatically:**
1. Loads schema from `schemas/users-schema.json` (or Glue if table exists)
2. Reads JSON from `s3://bucket/raw/users/*.json`
3. Auto-detects `user_id` as primary key
4. Maps JSON fields to schema columns
5. Generates partition columns (year/month/day)
6. Deduplicates based on primary key
7. Writes to `s3://bucket/processed/users/`
8. Registers table in Glue Data Catalog

### With Custom Configuration

Add `etl` section to your schema JSON:

```json
{
  "tableName": "custom_table",
  "columns": [...],
  "etl": {
    "inputPath": "s3://bucket/custom/path/*.json",
    "primaryKey": "custom_id",
    "columnMapping": {
      "json_field": "schema_field"
    },
    "computedFields": {
      "created_at": "current_timestamp()"
    }
  }
}
```

## Conventions

### Default Paths
- **Schema**: `schemas/{table_name}-schema.json` or Glue Data Catalog
- **JSON Input**: `s3://{bucket}/raw/{table_name}/*.json`
- **Output**: `s3://{bucket}/processed/{table_name}/`

### Primary Key Detection
1. `{table_name}_id` (e.g., `user_id` for `users` table)
2. `id`
3. First non-nullable column
4. First column

### Partition Columns
- Default: `year`, `month`, `day`
- Auto-generated from `created_at`/`processed_at` timestamp if available
- Or from schema `partitionKeys` definition

## Schema JSON Structure

### Basic Schema (Convention-Based)
```json
{
  "tableName": "users",
  "databaseName": "buddysystem",
  "columns": [
    {
      "name": "user_id",
      "type": "string",
      "nullable": false
    },
    {
      "name": "email",
      "type": "string",
      "nullable": false
    }
  ],
  "partitionKeys": [
    {"name": "year", "type": "int"},
    {"name": "month", "type": "int"},
    {"name": "day", "type": "int"}
  ]
}
```

### With ETL Configuration
```json
{
  "tableName": "users",
  "databaseName": "buddysystem",
  "columns": [...],
  "etl": {
    "inputPath": "s3://bucket/custom/path/*.json",  // Optional
    "primaryKey": "user_id",  // Optional: override auto-detection
    "columnMapping": {  // Optional: map JSON fields to schema
      "email_address": "email",
      "user_name": "username"
    },
    "computedFields": {  // Optional: computed fields
      "created_at": "current_timestamp()",
      "year": "year(current_timestamp())"
    }
  }
}
```

## Processing Steps

1. **Load Schema** - From Glue Data Catalog or JSON file
2. **Check Files** - Verify JSON files exist before reading
3. **Read JSON** - `spark.read.json()` with error handling
4. **Map Columns** - JSON fields → schema columns
5. **Apply Mappings** - Custom column mappings if configured
6. **Add Computed Fields** - Timestamps, partitions, etc.
7. **Deduplicate** - Remove duplicates within batch
8. **Filter Existing** - Remove records already in table
9. **Write Parquet** - Partitioned output to S3
10. **Register Table** - Update Glue Data Catalog

## Error Handling

- **No files found**: Exits gracefully with `job.commit()`
- **Empty files**: Detects and exits gracefully
- **Schema inference errors**: Handles gracefully, suggests causes
- **Missing fields**: Uses nulls or defaults based on nullable flag
- **Type mismatches**: Attempts conversion, uses defaults on failure

## Adding a New Table

1. **Create schema file**: `schemas/{table_name}-schema.json`
2. **Upload JSON files**: `s3://bucket/raw/{table_name}/*.json`
3. **Run ETL**: 
   ```bash
   python universal-etl.py \
     --JOB_NAME=process-{table} \
     --S3_BUCKET=my-bucket \
     --GLUE_DATABASE=buddysystem \
     --GLUE_TABLE={table_name}
   ```

That's it! No code changes needed.

## Examples

### Process Users Table
```bash
python universal-etl.py \
  --JOB_NAME=process-users \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=users
```

### Process Answers Table
```bash
python universal-etl.py \
  --JOB_NAME=process-answers \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=answers
```

### Process Multiple Tables
```bash
for table in users answers questionnaire_responses; do
  python universal-etl.py \
    --JOB_NAME=process-$table \
    --S3_BUCKET=my-bucket \
    --GLUE_DATABASE=buddysystem \
    --GLUE_TABLE=$table
done
```

## Comparison with Old Scripts

| Feature | `raw-to-iceberg.py` | `raw-users-to-processed.py` | `universal-etl.py` |
|---------|---------------------|------------------------------|---------------------|
| Input Format | Text files | JSON files | JSON files |
| Table Support | Hardcoded (questions) | Hardcoded (users) | **Any table** |
| Schema Source | JSON file | JSON file | **Glue or JSON** |
| Configuration | Hardcoded | Hardcoded | **Convention + Config** |
| Lines of Code | ~400 | ~300 | ~250 |
| Reusability | Single-purpose | Single-purpose | **Universal** |

## Migration Path

1. **Keep old scripts** for existing tables (if needed)
2. **Use universal-etl** for all new tables
3. **Gradually migrate** old tables to use universal-etl
4. **Deprecate** old scripts once migration complete

## Benefits

- ✅ **One script for all tables** - No code duplication
- ✅ **Easy to add tables** - Just create schema JSON
- ✅ **Consistent processing** - Same logic everywhere
- ✅ **Maintainable** - Fix bugs once, benefits all tables
- ✅ **Extensible** - Easy to add features (format support, transformations)

