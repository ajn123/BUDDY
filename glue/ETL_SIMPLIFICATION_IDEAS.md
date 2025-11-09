# ETL Simplification Ideas

## Current Problems
- Reads raw text files and manually parses them
- Complex schema mapping with manual field-by-field processing
- Lots of custom RDD transformations
- Manual deduplication logic
- Complex file tracking and normalization
- Hardcoded field mappings
- ~400 lines of code

## Proposed Simplifications

### 1. **Use Spark's Native JSON Reader**
   - Instead of `wholeTextFiles()` and manual parsing, use `spark.read.json()`
   - Spark automatically handles JSON parsing and schema inference
   - Much simpler: `df = spark.read.json("s3://bucket/raw/*.json")`
   - Handles nested JSON structures automatically

### 2. **Schema-First Approach**
   - Load schema JSON once at the start
   - Use schema to select/rename columns from JSON
   - Let Spark handle type coercion automatically
   - Use `select()` with column aliasing instead of manual mapping

### 3. **Simplified Column Mapping**
   - Use DataFrame operations instead of RDD transformations
   - Example: `df.select(col("json_field").alias("schema_field"))`
   - Use `withColumn()` for computed fields (like partition columns)
   - Use `coalesce()` or `when().otherwise()` for defaults

### 4. **Automatic Partition Column Generation**
   - Use `current_date()` and date functions instead of manual datetime
   - `withColumn("year", year(col("created_at")))`
   - `withColumn("month", month(col("created_at")))`
   - `withColumn("day", dayofmonth(col("created_at")))`

### 5. **Leverage Glue Job Bookmarks**
   - Use Glue's built-in job bookmarks instead of manual file tracking
   - Just use `job.init()` and `job.commit()` - Glue handles the rest
   - No need to track processed files manually

### 6. **Simplified Deduplication**
   - Use DataFrame `dropDuplicates()` on primary key
   - Or use window functions with `row_number()` for more control
   - No need to collect IDs to driver - let Spark handle it

### 7. **Direct Schema Application**
   - Read JSON with schema: `spark.read.schema(target_schema).json(path)`
   - Or read without schema and cast: `df.select([col(f).cast(type) for f in schema])`
   - Much cleaner than manual tuple building

### 8. **Simplified Table Creation**
   - Use `df.write.saveAsTable()` instead of manual SQL
   - Or use `df.write.option("path", s3_path).saveAsTable()`
   - Let Spark/Glue handle table registration

## Proposed New Flow

```
1. Load schema JSON → Convert to Spark StructType
2. Read JSON files from S3 → spark.read.json() or spark.read.schema().json()
3. Map columns → df.select() with aliases and computed columns
4. Add partition columns → df.withColumn() for year/month/day
5. Deduplicate → df.dropDuplicates(["id"])
6. Write → df.write.partitionBy().parquet() or .saveAsTable()
7. Done → job.commit()
```

## Key Simplifications

### Instead of:
- Manual RDD processing with `map()` functions
- Building tuples manually
- Complex field-by-field mapping
- Manual file tracking
- Manual ID collection for deduplication

### Use:
- DataFrame operations (select, withColumn, etc.)
- Spark's built-in JSON reader
- Glue job bookmarks
- DataFrame deduplication
- Schema-first approach

## Example Simplified Code Structure

```python
# 1. Load schema
schema = load_schema_json()  # ~20 lines

# 2. Read JSON
df = spark.read.json(f"s3://{bucket}/raw/*.json")  # 1 line

# 3. Map to schema columns
df = df.select(
    col("user_id").alias("user_id"),
    col("email").alias("email"),
    # ... map JSON fields to schema fields
    current_timestamp().alias("created_at"),
    year(current_timestamp()).alias("year"),
    month(current_timestamp()).alias("month"),
    dayofmonth(current_timestamp()).alias("day"),
)

# 4. Deduplicate
df = df.dropDuplicates(["user_id"])

# 5. Write
df.write.partitionBy("year", "month", "day").parquet(output_path)

# 6. Register table (if needed)
spark.sql(f"CREATE TABLE IF NOT EXISTS {table} ...")

job.commit()
```

## Benefits
- **~100-150 lines** instead of 400+
- **Easier to understand** - standard Spark patterns
- **Less error-prone** - fewer manual transformations
- **Better performance** - Spark optimizes DataFrame operations
- **Easier to maintain** - standard patterns developers know
- **More flexible** - easy to add new fields or change mappings

## Edge Cases to Handle
- Missing fields in JSON → use `coalesce()` or `when().otherwise()`
- Type mismatches → use `.cast()` on columns
- Nested JSON → use dot notation: `col("user.name")`
- Arrays in JSON → use `explode()` if needed
- Multiple JSON files with different schemas → use `mergeSchema=True`

## Questions to Consider
1. Should we support both single JSON objects and JSON arrays?
2. Do we need to handle schema evolution (new fields in JSON)?
3. What's the primary key for deduplication? (user_id, id, etc.)
4. Should we validate required fields before writing?
5. Do we need to handle nested JSON structures?

## Making It Extensible for Multiple Tables

### Goal: One ETL script that works for any table

### Approach 1: **Generic Function with Table Configuration**
```python
def process_table(bucket, database, table_name, config=None):
    """
    Generic function to process any table from JSON files
    
    Args:
        bucket: S3 bucket name
        database: Glue database name
        table_name: Table name (also used to find schema JSON)
        config: Optional dict with table-specific config:
            - primary_key: Column name for deduplication
            - partition_columns: List of partition columns (default: year, month, day)
            - json_path: S3 path pattern (default: s3://bucket/raw/{table}/*.json)
            - column_mapping: Dict mapping JSON fields to schema fields
    """
    # Load schema from schemas/{table_name}-schema.json
    # Process JSON files
    # Map columns
    # Deduplicate
    # Write
```

### Approach 2: **Schema-Driven Configuration**
- Store table-specific config in the schema JSON file itself
- Add optional `etl_config` section to schema files:
```json
{
  "tableName": "users",
  "etl_config": {
    "primary_key": "user_id",
    "partition_columns": ["year", "month", "day"],
    "json_path_pattern": "s3://bucket/raw/users/*.json",
    "column_mapping": {
      "email": "email",
      "user_id": "user_id",
      "name": "name"
    },
    "computed_columns": {
      "created_at": "current_timestamp()",
      "year": "year(current_timestamp())"
    }
  }
}
```

### Approach 3: **Convention-Based (Simplest)** - DETAILED

#### Core Philosophy
**Zero configuration by default** - everything is determined by naming conventions and schema structure. Just pass the table name, and the ETL figures out everything else.

#### Conventions

**1. Schema File Location**
- **Convention**: `schemas/{table_name}-schema.json`
- **Example**: For table `users` → `schemas/users-schema.json`
- **Example**: For table `questionnaire_responses` → `schemas/questionnaire_responses-schema.json`
- **Implementation**: 
  ```python
  schema_path = f"schemas/{table_name}-schema.json"
  # Try S3 first, then local
  schema = load_schema(f"s3://{bucket}/glue/schemas/{table_name}-schema.json")
  ```

**2. JSON Input Path**
- **Convention**: `s3://{bucket}/raw/{table_name}/*.json`
- **Example**: For table `users` → `s3://my-bucket/raw/users/*.json`
- **Example**: For table `questionnaire_responses` → `s3://my-bucket/raw/questionnaire_responses/*.json`
- **Implementation**:
  ```python
  json_path = f"s3://{bucket}/raw/{table_name}/*.json"
  df = spark.read.json(json_path)
  ```

**3. Primary Key Detection**
- **Convention**: Auto-detect from schema using this priority:
  1. Column named `{table_name}_id` (e.g., `user_id` for `users` table)
  2. Column named `id`
  3. First non-nullable column in schema
  4. If all nullable, use first column
- **Implementation**:
  ```python
  def find_primary_key(schema_json, table_name):
      columns = schema_json.get("columns", [])
      
      # Priority 1: {table}_id
      table_id_col = f"{table_name}_id"
      for col in columns:
          if col["name"] == table_id_col and not col.get("nullable", True):
              return table_id_col
      
      # Priority 2: id
      for col in columns:
          if col["name"] == "id" and not col.get("nullable", True):
              return "id"
      
      # Priority 3: First non-nullable
      for col in columns:
          if not col.get("nullable", True):
              return col["name"]
      
      # Priority 4: First column
      return columns[0]["name"] if columns else None
  ```

**4. Partition Columns**
- **Convention**: Always use `year`, `month`, `day` if they exist in schema
- **Auto-generation**: If they don't exist but `created_at` or `processed_at` exists, generate them
- **Implementation**:
  ```python
  def add_partition_columns(df, schema_json):
      partition_cols = ["year", "month", "day"]
      schema_has_partitions = any(
          col["name"] in partition_cols 
          for col in schema_json.get("columns", [])
      )
      
      if schema_has_partitions:
          # Check if we need to generate them
          has_timestamp = any(
              col["name"] in ["created_at", "processed_at", "timestamp"]
              for col in schema_json.get("columns", [])
          )
          
          if has_timestamp and "year" not in df.columns:
              # Generate from timestamp
              df = df.withColumn("year", year(col("created_at")))
              df = df.withColumn("month", month(col("created_at")))
              df = df.withColumn("day", dayofmonth(col("created_at")))
      
      return df
  ```

**5. Column Mapping**
- **Convention**: JSON field names must match schema column names exactly
- **Case sensitivity**: Case-insensitive matching (optional)
- **Missing fields**: Use `null` or default based on nullable flag
- **Extra fields**: Ignore fields in JSON that aren't in schema
- **Implementation**:
  ```python
  def map_columns_to_schema(df, schema_json):
      schema_columns = [col["name"] for col in schema_json.get("columns", [])]
      json_columns = df.columns
      
      # Build select list: schema_col -> json_col (if exists) or null
      select_exprs = []
      for schema_col in schema_columns:
          if schema_col in json_columns:
              # Direct match
              select_exprs.append(col(schema_col).alias(schema_col))
          else:
              # Missing column - use null or default
              col_def = next(
                  (c for c in schema_json["columns"] if c["name"] == schema_col),
                  None
              )
              if col_def and not col_def.get("nullable", True):
                  # Required field - use default based on type
                  default = get_default_value(col_def["type"])
                  select_exprs.append(lit(default).alias(schema_col))
              else:
                  # Nullable field
                  select_exprs.append(lit(None).cast(get_spark_type(col_def["type"])).alias(schema_col))
      
      return df.select(*select_exprs)
  ```

**6. Output Path**
- **Convention**: `s3://{bucket}/processed/{table_name}/`
- **Example**: `s3://my-bucket/processed/users/`
- **Implementation**:
  ```python
  output_path = f"s3://{bucket}/processed/{table_name}/"
  ```

**7. Table Registration**
- **Convention**: `{database}.{table_name}`
- **Example**: `buddysystem.users`
- **Implementation**:
  ```python
  table_name = schema_json.get("tableName") or table_name
  database = schema_json.get("databaseName") or database
  full_table_name = f"{database}.{table_name}"
  ```

#### Complete Implementation Example

```python
def process_table_convention_based(bucket, database, table_name):
    """
    Process table using pure conventions - zero configuration needed.
    
    Conventions:
    - Schema: schemas/{table_name}-schema.json
    - JSON: s3://{bucket}/raw/{table_name}/*.json
    - Primary key: Auto-detected
    - Partitions: year, month, day (auto-generated if needed)
    - Output: s3://{bucket}/processed/{table_name}/
    """
    
    # 1. Load schema
    schema_path = f"s3://{bucket}/glue/schemas/{table_name}-schema.json"
    schema_json = load_schema(schema_path)
    
    # 2. Determine paths
    json_path = f"s3://{bucket}/raw/{table_name}/*.json"
    output_path = f"s3://{bucket}/processed/{table_name}/"
    
    # 3. Find primary key
    primary_key = find_primary_key(schema_json, table_name)
    print(f"Using primary key: {primary_key}")
    
    # 4. Read JSON files
    print(f"Reading JSON from: {json_path}")
    df = spark.read.json(json_path)
    print(f"Read {df.count()} records")
    
    # 5. Map columns to schema
    df = map_columns_to_schema(df, schema_json)
    
    # 6. Add partition columns if needed
    df = add_partition_columns(df, schema_json)
    
    # 7. Deduplicate
    df = df.dropDuplicates([primary_key])
    print(f"After deduplication: {df.count()} records")
    
    # 8. Write partitioned Parquet
    partition_cols = ["year", "month", "day"]
    df.write \
        .mode("append") \
        .partitionBy(partition_cols) \
        .format("parquet") \
        .option("compression", "snappy") \
        .save(output_path)
    
    # 9. Register table
    table_name_final = schema_json.get("tableName", table_name)
    database_final = schema_json.get("databaseName", database)
    full_table = f"{database_final}.{table_name_final}"
    
    register_glue_table(spark, full_table, output_path, df.schema, partition_cols)
    
    print(f"Successfully processed {table_name}")
    return df
```

#### Usage Examples

**Example 1: Process users table**
```python
# That's it! Just the table name
process_table_convention_based(
    bucket="my-bucket",
    database="buddysystem", 
    table_name="users"
)
# Automatically:
# - Loads schemas/users-schema.json
# - Reads s3://my-bucket/raw/users/*.json
# - Uses user_id as primary key
# - Writes to s3://my-bucket/processed/users/
# - Registers as buddysystem.users
```

**Example 2: Process questionnaire_responses table**
```python
process_table_convention_based(
    bucket="my-bucket",
    database="buddysystem",
    table_name="questionnaire_responses"
)
# Automatically:
# - Loads schemas/questionnaire_responses-schema.json
# - Reads s3://my-bucket/raw/questionnaire_responses/*.json
# - Uses user_id as primary key (first non-nullable)
# - Writes to s3://my-bucket/processed/questionnaire_responses/
```

**Example 3: Process multiple tables**
```python
tables = ["users", "questionnaire_responses", "buddy_matches"]

for table in tables:
    try:
        process_table_convention_based(bucket, database, table)
        print(f"✓ {table}")
    except Exception as e:
        print(f"✗ {table}: {e}")
```

#### Advantages
- **Zero configuration** - Just table name
- **Consistent** - Same pattern for all tables
- **Predictable** - Easy to know where files go
- **Fast to add tables** - Create schema + upload JSON = done
- **Self-documenting** - Conventions are clear

#### Limitations
- **Rigid** - Can't easily override conventions
- **Requires strict naming** - JSON fields must match schema exactly
- **No custom transformations** - Can't do complex field mappings
- **Assumes standard patterns** - All tables must follow same structure

#### When to Use
- ✅ All tables follow similar structure
- ✅ JSON field names match schema column names
- ✅ Standard partitioning (year/month/day)
- ✅ Want simplest possible setup
- ✅ Don't need per-table customization

#### When NOT to Use
- ❌ Need different JSON paths per table
- ❌ Complex column mappings (JSON field ≠ schema field)
- ❌ Different partition strategies per table
- ❌ Need custom transformations per table
- ❌ Tables have very different structures

### Approach 4: **Hybrid: Convention + Override Config**
- Use conventions as defaults
- Allow config file to override:
```python
# config.yaml or config.json
tables:
  users:
    primary_key: user_id
    json_path: s3://bucket/raw/users/*.json
  questionnaire_responses:
    primary_key: user_id
    json_path: s3://bucket/raw/questionnaire/*.json
    column_mapping:
      responses_json: responses  # JSON field -> schema field
```

### Recommended: **Convention-Based with Schema Extensions**

**Schema JSON Structure:**
```json
{
  "tableName": "users",
  "databaseName": "buddysystem",
  "columns": [...],
  "etl": {
    "primaryKey": "user_id",  // Optional: defaults to first non-nullable column
    "jsonPath": "s3://bucket/raw/users/*.json",  // Optional: defaults to raw/{table}/*
    "columnMapping": {  // Optional: defaults to exact match
      "email_address": "email",  // JSON field -> schema field
      "user_name": "username"
    },
    "computedFields": {  // Optional: fields computed from functions
      "created_at": "current_timestamp()",
      "year": "year(current_timestamp())",
      "month": "month(current_timestamp())",
      "day": "dayofmonth(current_timestamp())"
    }
  }
}
```

**Generic ETL Function:**
```python
def process_table_from_json(bucket, database, table_name):
    """
    Process any table from JSON files using schema-driven configuration.
    
    Convention:
    - Schema: schemas/{table_name}-schema.json
    - JSON files: s3://{bucket}/raw/{table_name}/*.json
    - Primary key: From schema.etl.primaryKey or first non-nullable column
    """
    # 1. Load schema (with ETL config)
    schema = load_schema(f"schemas/{table_name}-schema.json")
    etl_config = schema.get("etl", {})
    
    # 2. Determine paths and keys
    json_path = etl_config.get("jsonPath", f"s3://{bucket}/raw/{table_name}/*.json")
    primary_key = etl_config.get("primaryKey", find_primary_key(schema))
    
    # 3. Read JSON
    df = spark.read.json(json_path)
    
    # 4. Map columns (from config or exact match)
    df = map_columns(df, schema, etl_config)
    
    # 5. Add computed fields
    df = add_computed_fields(df, etl_config.get("computedFields", {}))
    
    # 6. Deduplicate
    df = df.dropDuplicates([primary_key])
    
    # 7. Write
    partition_cols = schema.get("partitionKeys", [])
    df.write.partitionBy([p["name"] for p in partition_cols]).parquet(...)
    
    # 8. Register table
    register_table(database, table_name, df, schema)
```

### Benefits of Extensible Approach
- **One script for all tables** - just change table name parameter
- **Easy to add new tables** - create schema JSON, add JSON files, done
- **Consistent processing** - same logic for all tables
- **Minimal code duplication** - shared functions
- **Flexible** - can override conventions per table if needed

### Adding a New Table (Simple Process)
1. Create `schemas/{new_table}-schema.json` with column definitions
2. Optionally add `etl` section for custom config
3. Upload JSON files to `s3://bucket/raw/{new_table}/`
4. Run ETL with table name: `process_table_from_json(bucket, database, "new_table")`
5. Done!

### Implementation Structure
```
glue/
  ├── json-to-table.py          # Main generic ETL script
  ├── etl_utils.py              # Shared utilities:
  │   ├── load_schema()
  │   ├── map_columns()
  │   ├── add_computed_fields()
  │   ├── register_table()
  │   └── find_primary_key()
  └── table_configs/             # Optional: table-specific overrides
      ├── users.yaml
      └── questionnaire.yaml
```

### Example: Adding a New Table
```python
# In main script or separate job
tables = ["users", "questionnaire_responses", "buddy_matches"]

for table in tables:
    process_table_from_json(bucket, database, table)
    print(f"Processed {table}")
```

