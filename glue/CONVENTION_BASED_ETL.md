# Convention-Based ETL

This is a simplified ETL process that uses naming conventions to automatically process JSON files into Glue tables with zero configuration.

## How It Works

The ETL follows these conventions:

1. **Schema Source**: 
   - First tries to load from Glue Data Catalog (if table exists)
   - Falls back to `schemas/{table_name}-schema.json` if table doesn't exist
   - Automatically uploads schema to Glue Data Catalog when loaded from JSON
2. **JSON Input**: `s3://{bucket}/raw/{table_name}/*.json`
3. **Primary Key**: Auto-detected (table_id → id → first non-nullable → first column)
4. **Partitions**: `year`, `month`, `day` (auto-generated from timestamp if needed)
5. **Output**: `s3://{bucket}/processed/{table_name}/`
6. **Table Name**: `{database}.{table_name}`

## Usage

### Basic Usage

```bash
python json-to-table.py \
  --JOB_NAME=process-users \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=users
```

### What Happens Automatically

1. Tries to load schema from Glue Data Catalog (`buddysystem.users`)
2. If table doesn't exist, loads `schemas/users-schema.json` from S3 or local
3. If loaded from JSON, uploads schema to Glue Data Catalog for future use
4. Reads all JSON files from `s3://my-bucket/raw/users/*.json`
5. Maps JSON fields to schema columns (exact name match)
6. Auto-detects `user_id` as primary key
7. Generates `year`, `month`, `day` from `created_at` timestamp
8. Deduplicates based on primary key
9. Writes partitioned Parquet to `s3://my-bucket/processed/users/`
10. Registers/updates table in Glue Data Catalog as `buddysystem.users`

## Adding a New Table

To add a new table, you only need:

1. **Create schema file**: `schemas/{table_name}-schema.json`
   ```json
   {
     "tableName": "my_table",
     "databaseName": "buddysystem",
     "columns": [
       {
         "name": "id",
         "type": "string",
         "nullable": false
       },
       {
         "name": "created_at",
         "type": "timestamp",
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

2. **Upload JSON files** to `s3://bucket/raw/{table_name}/*.json`
   ```json
   {
     "id": "123",
     "created_at": "2025-01-15T10:00:00Z"
   }
   ```

3. **Run the ETL**:
   ```bash
   python json-to-table.py \
     --JOB_NAME=process-my-table \
     --S3_BUCKET=my-bucket \
     --GLUE_DATABASE=buddysystem \
     --GLUE_TABLE=my_table
   ```

That's it! No configuration needed.

## Primary Key Detection

The ETL automatically detects the primary key using this priority:

1. `{table_name}_id` (e.g., `user_id` for `users` table)
2. `id`
3. First non-nullable column
4. First column (if all nullable)

## Column Mapping

- **Exact match**: JSON field names must match schema column names exactly
- **Missing fields**: Uses `null` for nullable columns, defaults for required columns
- **Extra fields**: JSON fields not in schema are ignored

## Partition Columns

- If `year`, `month`, `day` exist in schema, they're used for partitioning
- If they don't exist but `created_at`/`processed_at` exists, they're auto-generated
- If no timestamp exists, uses current timestamp

## Examples

### Process Users Table
```bash
python json-to-table.py \
  --JOB_NAME=process-users \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=users
```

### Process Questionnaire Responses
```bash
python json-to-table.py \
  --JOB_NAME=process-questionnaire \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=questionnaire_responses
```

### Process Multiple Tables
```bash
for table in users questionnaire_responses buddy_matches; do
  python json-to-table.py \
    --JOB_NAME=process-$table \
    --S3_BUCKET=my-bucket \
    --GLUE_DATABASE=buddysystem \
    --GLUE_TABLE=$table
done
```

## File Structure

```
glue/
  ├── json-to-table.py    # Main ETL script
  ├── etl_utils.py        # Utility functions
  └── CONVENTION_BASED_ETL.md  # This file
```

## Requirements

- AWS Glue 4.0+
- Schema JSON files in `schemas/` directory (or S3)
- JSON files in `s3://bucket/raw/{table_name}/` directory

## Error Handling

- If schema file not found: Raises error
- If no JSON files found: Prints warning and exits
- If primary key not found: Uses first column
- If partition columns missing: Writes without partitioning

## Benefits

- ✅ Zero configuration - just table name
- ✅ Consistent pattern for all tables
- ✅ Easy to add new tables
- ✅ Self-documenting conventions
- ✅ ~150 lines vs ~400 lines in old script

