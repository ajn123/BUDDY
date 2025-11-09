"""
Convention-based ETL script to process JSON files into Glue tables.

Conventions:
- Schema: schemas/{table_name}-schema.json
- JSON: s3://{bucket}/raw/{table_name}/*.json
- Primary key: Auto-detected from schema
- Partitions: year, month, day (auto-generated if needed)
- Output: s3://{bucket}/processed/{table_name}/

Usage:
    python json-to-table.py --JOB_NAME=process-users --S3_BUCKET=my-bucket --GLUE_DATABASE=buddysystem --GLUE_TABLE=users
"""
import sys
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

print(f"Processing table: {table_name}")
print(f"Bucket: {bucket}")
print(f"Database: {database}")

# Determine paths using conventions (needed early for schema upload)
json_path = f"s3://{bucket}/raw/{table_name}/*.json"
output_path = f"s3://{bucket}/processed/{table_name}/"

# Step 1: Load schema - try Glue Data Catalog first, then fall back to JSON file
print(f"\nAttempting to load schema from Glue Data Catalog: {database}.{table_name}")
schema_json = load_schema_from_glue(spark, database, table_name)

if schema_json is None:
    # Fall back to loading from JSON schema file
    schema_path = f"s3://{bucket}/glue/schemas/{table_name}-schema.json"
    print(f"Table not found in Glue, loading schema from: {schema_path}")
    schema_json = load_schema(schema_path, bucket)
    
    # Upload schema to Glue Data Catalog for future use
    print(f"\nUploading schema to Glue Data Catalog...")
    try:
        upload_schema_to_glue(spark, schema_json, output_path)
        print("Schema successfully uploaded to Glue Data Catalog")
    except Exception as e:
        print(f"Warning: Could not upload schema to Glue: {e}")
        print("Continuing with schema from JSON file...")
else:
    print("Successfully loaded schema from Glue Data Catalog")

# Get final table and database names from schema (or use provided)
final_table_name = schema_json.get("tableName", table_name)
final_database = schema_json.get("databaseName", database)
full_table_name = f"{final_database}.{final_table_name}"

# Step 2: Display paths

print(f"\nJSON input path: {json_path}")
print(f"Output path: {output_path}")

# Step 3: Find primary key using convention
primary_key = find_primary_key(schema_json, table_name)
print(f"Primary key: {primary_key}")

# Step 4: Read JSON files
print(f"\nReading JSON files from: {json_path}")
try:
    df = spark.read.json(json_path)
    initial_count = df.count()
    print(f"Read {initial_count} records from JSON files")
    
    if initial_count == 0:
        print("Warning: No records found in JSON files")
        job.commit()
        sys.exit(0)
except Exception as e:
    print(f"Error reading JSON files: {e}")
    raise

# Step 5: Map columns to schema
print("\nMapping columns to schema...")
df = map_columns_to_schema(df, schema_json)
print(f"Schema columns: {df.columns}")

# Step 6: Add partition columns if needed
print("\nAdding partition columns...")
df = add_partition_columns(df, schema_json)

# Step 7: Deduplicate based on primary key
print(f"\nDeduplicating based on primary key: {primary_key}")
before_dedup = df.count()
df = df.dropDuplicates([primary_key])
after_dedup = df.count()
print(f"Records before deduplication: {before_dedup}")
print(f"Records after deduplication: {after_dedup}")
if before_dedup != after_dedup:
    print(f"Removed {before_dedup - after_dedup} duplicate records")

# Step 8: Write partitioned Parquet files
print(f"\nWriting to: {output_path}")

# Get partition columns from schema, or use default
partition_keys = schema_json.get("partitionKeys", [])
if partition_keys:
    partition_cols = [pk["name"] if isinstance(pk, dict) else pk for pk in partition_keys]
else:
    # Default to year, month, day if not specified
    partition_cols = ["year", "month", "day"]

# Check if partition columns exist in DataFrame
missing_partitions = [col for col in partition_cols if col not in df.columns]
if missing_partitions:
    print(f"Warning: Partition columns {missing_partitions} not found in DataFrame")
    # Filter to only existing partition columns
    partition_cols = [col for col in partition_cols if col in df.columns]

if partition_cols:
    df.write \
        .mode("append") \
        .partitionBy(partition_cols) \
        .format("parquet") \
        .option("compression", "snappy") \
        .save(output_path)
else:
    df.write \
        .mode("append") \
        .format("parquet") \
        .option("compression", "snappy") \
        .save(output_path)

print(f"Successfully wrote Parquet files")

# Step 9: Register table in Glue Data Catalog
print(f"\nRegistering table: {full_table_name}")
register_glue_table(spark, full_table_name, output_path, df.schema, partition_cols)

# Final summary
final_count = df.count()
print(f"\n{'='*60}")
print(f"Successfully processed {final_count} records for table: {table_name}")
print(f"Table registered as: {full_table_name}")
print(f"{'='*60}")

# Commit job (enables Glue job bookmarks)
job.commit()

