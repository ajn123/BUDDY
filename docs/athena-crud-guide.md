# Athena CRUD Operations with Parquet Files

This guide shows how to perform CRUD operations on Parquet files stored in S3, queryable via Athena.

## Architecture

```
JSON (raw/) → Athena CTAS → Parquet (processed/) → Query via Athena
```

## Setup

1. **Deploy infrastructure**: `sst deploy`
   - Creates Athena database: `buddysystem`
   - Creates table: `users` with partition projection
   - Table points to: `s3://bucket/processed/users/`

## CRUD Operations

### CREATE - Add New User

**Option 1: Write JSON, then convert to Parquet via Athena CTAS**

```sql
-- Step 1: Write JSON to raw/ (via API/Lambda)
-- JSON file: s3://bucket/raw/users/2024/11/8/userId_timestamp.json

-- Step 2: Convert JSON to Parquet using Athena CTAS
CREATE TABLE buddysystem.users_temp
WITH (
  format = 'PARQUET',
  parquet_compression = 'SNAPPY',
  partitioned_by = ARRAY['year', 'month', 'day'],
  external_location = 's3://bucket/processed/users/'
) AS
SELECT 
  user_id,
  email,
  username,
  user_status,
  CAST(created_at AS timestamp) as created_at,
  CAST(last_login_at AS timestamp) as last_login_at,
  user_attributes.name as name,
  year,
  month,
  day
FROM buddysystem.users_json
WHERE year = 2024 AND month = 11 AND day = 8;
```

**Option 2: Direct Parquet write (via Lambda with parquet library)**

Write Parquet files directly to: `s3://bucket/processed/users/year=2024/month=11/day=8/`

### READ - Query Users

```sql
-- Query all users
SELECT * FROM buddysystem.users;

-- Query with partition filters (faster)
SELECT * FROM buddysystem.users 
WHERE year = 2024 AND month = 11 AND day = 8;

-- Query specific user
SELECT * FROM buddysystem.users 
WHERE user_id = 'abc123';
```

### UPDATE - Update User Data

Since Athena external tables are read-only, updates work by:

1. **Overwrite partition**: Write new Parquet file to same partition
2. **Or use Athena INSERT INTO** (if using Iceberg format)

```sql
-- Option 1: Delete old partition, write new one
-- (Delete files from S3, then write new Parquet)

-- Option 2: Use Athena to create updated Parquet
INSERT INTO buddysystem.users
SELECT 
  user_id,
  'newemail@example.com' as email,  -- Updated email
  username,
  user_status,
  created_at,
  CURRENT_TIMESTAMP as last_login_at,  -- Updated timestamp
  name,
  year,
  month,
  day
FROM buddysystem.users
WHERE user_id = 'abc123';
```

### DELETE - Remove User

```sql
-- Option 1: Delete Parquet files from S3 directly
-- Use AWS CLI or SDK to delete: s3://bucket/processed/users/year=X/month=Y/day=Z/userId.parquet

-- Option 2: Use Athena to create new Parquet without deleted records
CREATE TABLE buddysystem.users_temp AS
SELECT * FROM buddysystem.users
WHERE user_id != 'abc123';  -- Exclude deleted user

-- Then replace the partition files
```

## Recommended Workflow

1. **Write JSON to raw/** (simple, fast)
2. **Periodically run Athena CTAS** to convert JSON → Parquet (scheduled or on-demand)
3. **Query Parquet via Athena** (fast, efficient)

## Partition Projection

The table uses partition projection, so:
- ✅ No `MSCK REPAIR TABLE` needed
- ✅ Partitions discovered automatically
- ✅ Fast queries with partition filters

## Example: Complete User Creation Flow

```typescript
// 1. Write user JSON to raw/
await s3.putObject({
  Bucket: bucket,
  Key: `raw/users/2024/11/8/userId_123.json`,
  Body: JSON.stringify(userData)
});

// 2. Convert to Parquet via Athena CTAS (or scheduled job)
// Run in Athena:
CREATE TABLE buddysystem.users_new AS
SELECT * FROM buddysystem.users_json
WHERE year = 2024 AND month = 11 AND day = 8;

// 3. Query via Athena
SELECT * FROM buddysystem.users WHERE user_id = 'userId';
```

