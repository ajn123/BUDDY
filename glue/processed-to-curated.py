import sys
from awsglue.transforms import *
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from awsglue.context import GlueContext
from awsglue.job import Job
from pyspark.sql import functions as F
from pyspark.sql.types import *
from datetime import datetime, timedelta

## @params: [JOB_NAME, S3_BUCKET, GLUE_DATABASE, SOURCE_TABLE, TARGET_TABLE]
args = getResolvedOptions(sys.argv, [
    'JOB_NAME', 
    'S3_BUCKET', 
    'GLUE_DATABASE', 
    'SOURCE_TABLE', 
    'TARGET_TABLE'
])

sc = SparkContext()
glueContext = GlueContext(sc)
spark = glueContext.spark_session
job = Job(glueContext)
job.init(args['JOB_NAME'], args)

bucket = args['S3_BUCKET']
database = args['GLUE_DATABASE']
source_table = args['SOURCE_TABLE']
target_table = args['TARGET_TABLE']

source_iceberg_table = f"{database}.{source_table}"
target_iceberg_table = f"{database}.{target_table}"

print(f"Processing: {source_iceberg_table} -> {target_iceberg_table}")

# Step 1: Read from processed (Silver) layer
print(f"\nReading from processed table: {source_iceberg_table}")
processed_df = spark.table(source_iceberg_table)

# Step 2: Apply business logic and aggregations
print("\nApplying aggregations and transformations...")

# Example: Daily question statistics
curated_df = processed_df.groupBy(
    F.col("year"),
    F.col("month"),
    F.col("day"),
    F.col("status")
).agg(
    F.count("*").alias("question_count"),
    F.countDistinct("question_id").alias("unique_questions"),
    F.min("processed_at").alias("first_processed"),
    F.max("processed_at").alias("last_processed")
).withColumn(
    "date", 
    F.to_date(
        F.concat_ws("-", 
            F.col("year"), 
            F.lpad(F.col("month"), 2, "0"), 
            F.lpad(F.col("day"), 2, "0")
        )
    )
).withColumn(
    "created_at", 
    F.current_timestamp()
).select(
    "date",
    "year",
    "month",
    "day",
    "status",
    "question_count",
    "unique_questions",
    "first_processed",
    "last_processed",
    "created_at"
)

print(f"\nProcessed {curated_df.count()} aggregated records")

# Step 3: Check if target table exists, create schema if needed
try:
    # Try to read the table to check if it exists
    existing_df = spark.table(target_iceberg_table)
    existing_schema = existing_df.schema
    print(f"Target table exists with {len(existing_schema.fields)} columns")
    
    # Ensure schema compatibility
    curated_df = curated_df.select([col for col in curated_df.columns if col in [f.name for f in existing_schema.fields]])
    
except Exception as e:
    print(f"Target table does not exist or error reading: {e}")
    print("Table will be created with current schema")

# Step 4: Write to curated (Gold) layer Iceberg table
print(f"\nWriting to curated table: {target_iceberg_table}")

curated_df.write \
    .format("iceberg") \
    .mode("append") \
    .option("write-mode", "append") \
    .saveAsTable(target_iceberg_table)

print(f"Successfully wrote {curated_df.count()} records to {target_iceberg_table}")

job.commit()

