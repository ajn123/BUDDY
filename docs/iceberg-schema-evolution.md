# Iceberg Schema Evolution Guide

## Overview

Your Athena database now uses **Iceberg tables** which support:
- ✅ **Schema Evolution**: Add/remove columns, change types without breaking existing data
- ✅ **ACID Transactions**: Reliable data operations
- ✅ **Time Travel**: Query historical versions of data
- ✅ **Easy Table Management**: Just add schema JSON files

## How It Works

### Current Setup

1. **Tables are automatically created** from schema JSON files in `schemas/` directory
2. **Iceberg format** is used for Parquet tables (supports schema evolution)
3. **JSON tables** are also created for querying raw data directly

### Adding a New Table

1. Create a new schema JSON file in `schemas/` directory:
   ```json
   {
     "tableName": "my_new_table",
     "databaseName": "buddysystem",
     "description": "My new table",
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
       {
         "name": "year",
         "type": "int"
       },
       {
         "name": "month",
         "type": "int"
       },
       {
         "name": "day",
         "type": "int"
       }
     ],
     "tableProperties": {
       "classification": "parquet"
     }
   }
   ```

2. Deploy infrastructure:
   ```bash
   npx sst deploy
   ```

3. The table is automatically created! 🎉

### Evolving a Schema

To add a new column to an existing table:

1. **Update the schema JSON file**:
   ```json
   {
     "columns": [
       // ... existing columns ...
       {
         "name": "new_field",
         "type": "string",
         "nullable": true,  // Important: set to true for new columns
         "comment": "New field added on 2025-01-15"
       }
     ]
   }
   ```

2. **Redeploy**:
   ```bash
   npx sst deploy
   ```

3. **The new column is automatically available!**
   - Existing data remains queryable
   - New column will be `NULL` for existing rows
   - New writes can include the new column

### Schema Evolution Best Practices

1. **Add new columns with `nullable: true`** to ensure backward compatibility
2. **Don't remove columns immediately** - mark them as deprecated first
3. **Type changes**: Iceberg supports some type changes (e.g., `int` → `bigint`), but be careful with incompatible changes
4. **Test schema changes** in a development environment first

### CRUD Operations

#### CREATE (Insert Data)

```sql
-- Insert via Athena
INSERT INTO buddysystem.users (user_id, email, created_at, year, month, day)
VALUES ('abc123', 'user@example.com', CURRENT_TIMESTAMP, 2025, 1, 15);

-- Or write Parquet files directly to S3 (Iceberg will detect them)
-- Location: s3://bucket/processed/users/
```

#### READ (Query Data)

```sql
-- Query all data
SELECT * FROM buddysystem.users WHERE year = 2025;

-- Query with new columns (even if they don't exist in old data)
SELECT user_id, email, new_field FROM buddysystem.users;
-- Old rows will have NULL for new_field
```

#### UPDATE (Modify Data)

```sql
-- Iceberg supports UPDATE statements
UPDATE buddysystem.users
SET email = 'newemail@example.com'
WHERE user_id = 'abc123';
```

#### DELETE (Remove Data)

```sql
-- Iceberg supports DELETE statements
DELETE FROM buddysystem.users
WHERE user_id = 'abc123';
```

### Time Travel Queries

Iceberg supports querying historical versions:

```sql
-- Query data as it was 1 hour ago
SELECT * FROM buddysystem.users FOR SYSTEM_TIME AS OF (CURRENT_TIMESTAMP - INTERVAL '1' HOUR);

-- Query specific snapshot
SELECT * FROM buddysystem.users FOR SYSTEM_VERSION AS OF <snapshot_id>;
```

### Migration from Regular Parquet Tables

If you have existing regular Parquet tables, you can migrate them to Iceberg:

1. **Create Iceberg table** (via schema JSON + deploy)
2. **Copy data** using CTAS:
   ```sql
   CREATE TABLE buddysystem.users_iceberg
   WITH (
     table_type = 'ICEBERG',
     format = 'PARQUET'
   )
   AS SELECT * FROM buddysystem.users_old;
   ```

### Troubleshooting

#### Table exists but queries return no data

Iceberg tables need to be initialized with at least one write operation. If you just created the table:
1. Insert a test row, OR
2. Write at least one Parquet file to the table location

#### Schema changes not appearing

1. Make sure you redeployed: `npx sst deploy`
2. Check that the schema JSON file is correct
3. Verify the table properties include `table_type = 'ICEBERG'`

#### Can't query after schema change

Iceberg handles schema evolution automatically. If you're having issues:
1. Check that new columns have `nullable: true` in the schema
2. Verify the table was updated: `DESCRIBE buddysystem.users;`
3. Try querying with explicit column names first

## Benefits Over Regular Parquet Tables

| Feature | Regular Parquet | Iceberg |
|---------|----------------|---------|
| Schema Evolution | ❌ Manual rewrite | ✅ Automatic |
| ACID Transactions | ❌ No | ✅ Yes |
| Updates/Deletes | ❌ No | ✅ Yes |
| Time Travel | ❌ No | ✅ Yes |
| Concurrent Writes | ⚠️ Limited | ✅ Safe |
| Query Performance | ✅ Fast | ✅ Fast |

## Next Steps

1. **Add your first table**: Create a schema JSON file and deploy
2. **Test schema evolution**: Add a column to an existing table
3. **Explore time travel**: Query historical versions of your data

For more information, see:
- [Apache Iceberg Documentation](https://iceberg.apache.org/)
- [AWS Athena Iceberg Tables](https://docs.aws.amazon.com/athena/latest/ug/querying-iceberg.html)

