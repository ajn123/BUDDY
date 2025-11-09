# Schema Definitions

This directory contains centralized schema definitions for the BUDDY data lakehouse.

## Schema Files

- **`questions-schema.json`**: Schema definition for the questions table (used by Glue ETL jobs)
  - Defines columns, types, nullable flags, and comments
  - Defines partition keys
  - Defines table properties (classification, compression, etc.)

- **`survey-questions-schema.json`**: Legacy schema definition for survey questions table
  - Avro schema (for streaming/ingestion)
  - Iceberg table schema (for Athena/Glue)
  - Parquet schema (for file writing)

## Schema Loaders

### Python (`load_schema.py`)
Helper module for Glue ETL scripts to load schema definitions:
- `load_schema_json()`: Load schema JSON file
- `get_spark_schema_from_json()`: Convert JSON schema to PySpark StructType
- `get_table_info()`: Get table metadata (name, database, partitions, etc.)

### TypeScript (`load_schema.ts`)
Helper module for infrastructure code to load schema definitions:
- `loadSchemaJson()`: Load schema JSON file
- `getGlueColumns()`: Get Glue column definitions
- `getGluePartitionKeys()`: Get Glue partition key definitions
- `getTableInfo()`: Get table metadata

## Usage

### In Glue ETL Scripts

The Glue script (`glue/raw-to-iceberg.py`) automatically loads the schema from:
1. S3: `s3://bucket/glue/schemas/questions-schema.json` (production)
2. Local file: `../schemas/questions-schema.json` (development/testing)

### In Infrastructure Code

The infrastructure code (`infra/glue.ts`) loads the schema at build time:

```typescript
import { getTableInfo, getGlueColumns, getGluePartitionKeys } from "../schemas/load_schema";

const schemaInfo = getTableInfo("questions-schema.json");
const schemaColumns = getGlueColumns("questions-schema.json");
const schemaPartitionKeys = getGluePartitionKeys("questions-schema.json");
```

## Schema Management

### Updating Schemas

1. **Update the JSON schema file** in `schemas/questions-schema.json`
2. **Deploy infrastructure** - The schema file is automatically uploaded to S3
3. **Glue jobs** will automatically use the new schema on next run

### Schema Evolution

When adding new columns:
1. Add the column to `schemas/questions-schema.json`
2. Set `nullable: true` for new columns (to allow existing data)
3. Deploy infrastructure
4. The Glue script will automatically handle schema evolution

### Key Differences: `string` vs `varchar(n)`

- **`string`**: Unlimited length (use when length is unknown/unbounded)
- **`varchar(n)`**: Fixed maximum length (better for validation, storage efficiency)

**Recommendation**: Use `string` in Glue schemas (as defined in JSON), as Glue uses Hive types which map `string` to `varchar`.

## Schema Registry (Future)

For production, consider using AWS Glue Schema Registry:
- Centralized schema management
- Schema versioning
- Compatibility checking
- Integration with Kinesis, MSK, etc.

