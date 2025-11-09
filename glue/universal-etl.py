"""
Universal ETL script for processing JSON files into Glue tables.

Works with any table/schema using convention-based defaults:
- Schema: schemas/{table_name}-schema.json or Glue Data Catalog
- JSON: s3://{bucket}/raw/{table_name}/*.json (or custom path in schema.etl.inputPath)
- Primary key: Auto-detected from schema
- Partitions: year, month, day (auto-generated if needed)
- Output: s3://{bucket}/processed/{table_name}/

Optional schema.etl configuration:
{
  "etl": {
    "inputPath": "s3://bucket/custom/path/*.json",  // Override default path
    "primaryKey": "custom_id",  // Override auto-detection
    "columnMapping": {  // JSON field -> schema field
      "json_field": "schema_field"
    },
    "computedFields": {  // Computed fields
      "created_at": "current_timestamp()"
    }
  }
}

Usage:
    python universal-etl.py --JOB_NAME=process-table --S3_BUCKET=my-bucket --GLUE_DATABASE=buddysystem --GLUE_TABLE=users
"""
import sys
import boto3
from awsglue.utils import getResolvedOptions
from awsglue.context import GlueContext
from awsglue.job import Job
from pyspark.context import SparkContext
from pyspark.sql.functions import col

from etl_utils import (
    load_schema,
    load_schema_from_glue,
    upload_schema_to_glue,
    find_primary_key,
    map_columns_to_schema,
    add_partition_columns,
    register_glue_table
)

# Get job parameters
args = getResolvedOptions(sys.argv, ['JOB_NAME', 'S3_BUCKET', 'GLUE_DATABASE', 'GLUE_TABLE'])

# Initialize Glue context
sc = SparkContext()
glueContext = GlueContext(sc)
spark = glueContext.spark_session
job = Job(glueContext)
job.init(args['JOB_NAME'], args)

bucket = args['S3_BUCKET']
database = args['GLUE_DATABASE']
table_name = args['GLUE_TABLE']

print(f"{'='*60}")
print(f"Universal ETL - Processing table: {table_name}")
print(f"Bucket: {bucket}")
print(f"Database: {database}")
print(f"{'='*60}")

# Step 1: Load schema - try Glue Data Catalog first, then fall back to JSON file
print(f"\n[Step 1] Loading schema...")
print(f"Attempting to load from Glue Data Catalog: {database}.{table_name}")
schema_json = load_schema_from_glue(spark, database, table_name)

if schema_json is None:
    # Fall back to loading from JSON schema file
    schema_path = f"s3://{bucket}/glue/schemas/{table_name}-schema.json"
    print(f"Table not found in Glue, loading schema from: {schema_path}")
    schema_json = load_schema(schema_path, bucket)
    
    # Upload schema to Glue Data Catalog for future use
    output_path = f"s3://{bucket}/processed/{table_name}/"
    print(f"\nUploading schema to Glue Data Catalog...")
    try:
        upload_schema_to_glue(spark, schema_json, output_path)
        print("✓ Schema successfully uploaded to Glue Data Catalog")
    except Exception as e:
        print(f"⚠ Warning: Could not upload schema to Glue: {e}")
        print("Continuing with schema from JSON file...")
else:
    print("✓ Successfully loaded schema from Glue Data Catalog")

# Get final table and database names from schema (or use provided)
final_table_name = schema_json.get("tableName", table_name)
final_database = schema_json.get("databaseName", database)
full_table_name = f"{final_database}.{final_table_name}"

# Get ETL configuration from schema (optional)
etl_config = schema_json.get("etl", {})

# Step 2: Determine paths using conventions or ETL config
print(f"\n[Step 2] Determining paths...")
# Default to directory path (Spark will read all JSON files recursively)
raw_json_path = etl_config.get("inputPath") or f"s3://{bucket}/raw/{table_name}/"
output_path = f"s3://{bucket}/processed/{table_name}/"

# Normalize input path - remove wildcards (Spark reads directories recursively)
json_path = raw_json_path
if json_path.endswith("/*.json"):
    json_path = json_path.replace("/*.json", "/")
elif json_path.endswith("*.json"):
    json_path = json_path.replace("*.json", "")
# Ensure path ends with / for directory reading
if not json_path.endswith("/"):
    json_path = json_path + "/"

print(f"Raw JSON input path (from config): {raw_json_path}")
print(f"Normalized JSON input path: {json_path}")
print(f"Output path: {output_path}")

# Step 3: Find primary key using convention or ETL config
print(f"\n[Step 3] Detecting primary key...")
primary_key = etl_config.get("primaryKey") or find_primary_key(schema_json, table_name)
print(f"Primary key: {primary_key}")

# Step 4: Check if JSON files exist before reading
print(f"\n[Step 4] Checking for JSON files...")
try:
    s3_client = boto3.client('s3')
    # Extract bucket and prefix from normalized path
    if json_path.startswith("s3://"):
        path_parts = json_path.replace("s3://", "").split("/")
        check_bucket = path_parts[0]
        # json_path is already normalized (ends with /), so use it directly
        check_prefix = "/".join(path_parts[1:])
    else:
        check_bucket = bucket
        check_prefix = json_path.replace(f"s3://{bucket}/", "")
    
    # Ensure prefix ends with / for directory listing
    if not check_prefix.endswith("/"):
        check_prefix = check_prefix + "/"
    
    print(f"Checking for files in s3://{check_bucket}/{check_prefix}")
    # List objects to check if files exist
    response = s3_client.list_objects_v2(Bucket=check_bucket, Prefix=check_prefix, MaxKeys=1)
    if 'Contents' not in response or len(response['Contents']) == 0:
        print(f"⚠ No JSON files found in {json_path}")
        print("No data to process - exiting gracefully")
        job.commit()
        sys.exit(0)
    
    # Count total files (optional, for info)
    full_response = s3_client.list_objects_v2(Bucket=check_bucket, Prefix=check_prefix)
    file_count = len(full_response.get('Contents', []))
    print(f"✓ Found {file_count} file(s) in {json_path}")
except Exception as e:
    print(f"⚠ Error checking for files: {e}")
    print("Will attempt to read anyway...")

# Step 5: Read JSON files
print(f"\n[Step 5] Reading JSON files...")
print(f"Using normalized path: {json_path}")
try:
    # json_path is already normalized in Step 2
    df = spark.read.json(json_path)
    initial_count = df.count()
    print(f"✓ Read {initial_count} records from JSON files")
    
    if initial_count == 0:
        print("⚠ Warning: No records found in JSON files (files may be empty)")
        print("Exiting gracefully")
        job.commit()
        sys.exit(0)
except Exception as e:
    error_msg = str(e)
    if "Unable to infer schema" in error_msg or "AnalysisException" in error_msg:
        print(f"⚠ Error: {error_msg}")
        print("This usually means:")
        print("  - No JSON files exist at the path")
        print("  - Files are empty or invalid JSON")
        print("  - Files don't contain valid JSON objects")
        print("Exiting gracefully")
        job.commit()
        sys.exit(0)
    else:
        print(f"✗ Error reading JSON files: {e}")
        raise

# Step 6: Map columns to schema
print(f"\n[Step 6] Mapping columns to schema...")

# Apply column mapping if configured
column_mapping = etl_config.get("columnMapping", {})
if column_mapping:
    print(f"Applying column mappings: {column_mapping}")
    # Rename columns based on mapping
    for json_field, schema_field in column_mapping.items():
        if json_field in df.columns and schema_field not in df.columns:
            df = df.withColumnRenamed(json_field, schema_field)
            print(f"  Mapped: {json_field} -> {schema_field}")

# Map columns to schema (handles missing fields, type conversion)
print(f"\n[Step 6] Mapping columns to schema...")
print(f"  Columns before mapping: {df.columns}")
df = map_columns_to_schema(df, schema_json)
print(f"  Columns after mapping: {df.columns}")

# Step 7: Add computed fields if configured
computed_fields = etl_config.get("computedFields", {})
if computed_fields:
    print(f"\n[Step 7] Adding computed fields...")
    from pyspark.sql.functions import expr
    for field_name, expression in computed_fields.items():
        if field_name not in df.columns:
            df = df.withColumn(field_name, expr(expression))
            print(f"  Added: {field_name} = {expression}")

# Step 8: Add partition columns if needed
print(f"\n[Step 8] Adding partition columns...")
print(f"  Columns before adding partitions: {df.columns}")
df = add_partition_columns(df, schema_json)
print(f"  Columns after adding partitions: {df.columns}")

# Verify partition columns exist
partition_keys = schema_json.get("partitionKeys", [])
if partition_keys:
    expected_partitions = [pk["name"] if isinstance(pk, dict) else pk for pk in partition_keys]
    missing = [p for p in expected_partitions if p not in df.columns]
    if missing:
        print(f"  ⚠ WARNING: Expected partition columns {missing} are missing from DataFrame!")
    else:
        print(f"  ✓ All partition columns present: {expected_partitions}")

# Step 9: Deduplicate based on primary key
print(f"\n[Step 9] Deduplicating based on primary key: {primary_key}")

# Check for existing records in table
existing_ids = set()
try:
    existing_df = spark.table(full_table_name)
    if primary_key in existing_df.columns:
        existing_ids = set(existing_df.select(primary_key).distinct().rdd.map(lambda row: row[0]).collect())
        print(f"Found {len(existing_ids)} existing {primary_key} values in table")
except Exception as e:
    print(f"Could not read existing table (may not exist): {e}")

# Deduplicate within batch
before_dedup = df.count()
df = df.dropDuplicates([primary_key])
after_dedup = df.count()
print(f"Records before deduplication: {before_dedup}")
print(f"Records after deduplication: {after_dedup}")
if before_dedup != after_dedup:
    print(f"  Removed {before_dedup - after_dedup} duplicate records within batch")

# Filter out existing records
if existing_ids:
    before_filter = df.count()
    df = df.filter(~df[primary_key].isin(list(existing_ids)))
    after_filter = df.count()
    if before_filter != after_filter:
        print(f"  Filtered out {before_filter - after_filter} records that already exist in table")
    print(f"Final record count: {after_filter}")
else:
    print(f"Final record count: {after_dedup}")

# Step 10: Write partitioned Parquet files
print(f"\n[Step 10] Writing to Parquet...")

# Get partition columns from schema, or use default
partition_keys = schema_json.get("partitionKeys", [])
if partition_keys:
    partition_cols = [pk["name"] if isinstance(pk, dict) else pk for pk in partition_keys]
else:
    # Default to year, month, day if not specified
    partition_cols = ["year", "month", "day"]

# Check if partition columns exist in DataFrame
missing_partitions = [c for c in partition_cols if c not in df.columns]
if missing_partitions:
    print(f"⚠ Warning: Partition columns {missing_partitions} not found in DataFrame")
    # Filter to only existing partition columns
    partition_cols = [c for c in partition_cols if c in df.columns]

# If no partition columns exist, set to empty list (will write without partitioning)
if not partition_cols:
    print("⚠ Warning: No partition columns found in DataFrame - writing without partitioning")
    partition_cols = []

if partition_cols:
    print(f"Partitioning by: {partition_cols}")
    df.write \
        .mode("append") \
        .partitionBy(partition_cols) \
        .format("parquet") \
        .option("compression", "snappy") \
        .save(output_path)
else:
    print("Writing without partitioning")
    df.write \
        .mode("append") \
        .format("parquet") \
        .option("compression", "snappy") \
        .save(output_path)

print(f"✓ Successfully wrote Parquet files to {output_path}")

# Step 11: Register table in Glue Data Catalog
print(f"\n[Step 11] Registering table in Glue Data Catalog...")
register_glue_table(spark, full_table_name, output_path, df.schema, partition_cols)

# Final summary
final_count = df.count()
print(f"\n{'='*60}")
print(f"✓ SUCCESS - Universal ETL completed")
print(f"{'='*60}")
print(f"Table: {table_name}")
print(f"Registered as: {full_table_name}")
print(f"Records processed: {final_count}")
print(f"Output: {output_path}")
print(f"{'='*60}")

# Commit job (enables Glue job bookmarks)
job.commit()

