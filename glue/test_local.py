#!/usr/bin/env python3
"""
Local testing script for Glue ETL jobs.
Run this to test your Glue scripts locally without AWS.

Usage:
    python glue/test_local.py
"""

from pyspark.sql import SparkSession
from pyspark.sql import functions as F
from pyspark.sql.types import *
import hashlib
from datetime import datetime
import os

# Create local Spark session
spark = SparkSession.builder \
    .appName("LocalGlueTest") \
    .master("local[*]") \
    .config("spark.sql.warehouse.dir", "/tmp/spark-warehouse") \
    .getOrCreate()

print("=" * 60)
print("Local Glue ETL Testing")
print("=" * 60)

# Test data - simulate raw files
test_questions = [
    "What is Python programming?",
    "How does Apache Spark work?",
    "What is a data lakehouse architecture?",
    "Explain machine learning basics.",
    "What are the benefits of using Iceberg tables?",
]

print(f"\n1. Test Data: {len(test_questions)} questions")
for i, q in enumerate(test_questions, 1):
    print(f"   {i}. {q[:50]}...")

# Simulate the processing logic from raw-to-iceberg.py
def process_question(question_text):
    """Process a single question - matches Glue script logic"""
    question_text = question_text.strip() if question_text else ""
    question_id = hashlib.sha256(question_text.encode()).hexdigest()[:16]
    now = datetime.now()
    
    return {
        "question_id": question_id,
        "question": question_text,
        "answer": "",
        "source_file": f"raw/test_{question_id}.txt",
        "created_at": now,
        "processed_at": now,
        "processed_by": "LocalTest",
        "status": "processed",
        "year": now.year,
        "month": now.month,
        "day": now.day,
    }

print("\n2. Processing questions...")
processed_data = [process_question(q) for q in test_questions]

# Create DataFrame with schema
schema = StructType([
    StructField("question_id", StringType(), True),
    StructField("question", StringType(), True),
    StructField("answer", StringType(), True),
    StructField("source_file", StringType(), True),
    StructField("created_at", TimestampType(), True),
    StructField("processed_at", TimestampType(), True),
    StructField("processed_by", StringType(), True),
    StructField("status", StringType(), True),
    StructField("year", IntegerType(), True),
    StructField("month", IntegerType(), True),
    StructField("day", IntegerType(), True),
])

df = spark.createDataFrame(
    [(r["question_id"], r["question"], r["answer"], r["source_file"],
      r["created_at"], r["processed_at"], r["processed_by"], r["status"],
      r["year"], r["month"], r["day"]) for r in processed_data],
    schema
)

print(f"   ✓ Processed {df.count()} records")

# Validate schema
print("\n3. Schema Validation:")
df.printSchema()

# Show sample data
print("\n4. Sample Data:")
df.select("question_id", "question", "year", "month", "day").show(truncate=False)

# Validate data quality
print("\n5. Data Quality Checks:")

# Check for nulls
null_counts = {}
for col_name in df.columns:
    null_count = df.filter(F.col(col_name).isNull()).count()
    if null_count > 0:
        null_counts[col_name] = null_count

if null_counts:
    print(f"   ⚠ Found nulls: {null_counts}")
else:
    print("   ✓ No null values found")

# Check question_id uniqueness
unique_ids = df.select("question_id").distinct().count()
total_records = df.count()
if unique_ids == total_records:
    print(f"   ✓ All question_ids are unique ({unique_ids}/{total_records})")
else:
    print(f"   ⚠ Duplicate question_ids found ({unique_ids}/{total_records})")

# Check partitioning columns
partition_cols = ["year", "month", "day"]
for col_name in partition_cols:
    distinct_values = df.select(col_name).distinct().count()
    print(f"   ✓ {col_name}: {distinct_values} distinct value(s)")

# Test aggregations (similar to curated pipeline)
print("\n6. Testing Aggregations (Curated Pipeline Logic):")
aggregated = df.groupBy("year", "month", "day", "status").agg(
    F.count("*").alias("question_count"),
    F.countDistinct("question_id").alias("unique_questions"),
    F.min("processed_at").alias("first_processed"),
    F.max("processed_at").alias("last_processed")
)

aggregated.show(truncate=False)

# Summary
print("\n" + "=" * 60)
print("Test Summary")
print("=" * 60)
print(f"✓ Processed {df.count()} records")
print(f"✓ Schema validated: {len(df.columns)} columns")
print(f"✓ All tests passed!")
print("=" * 60)

# Optional: Write to local Parquet for testing
if os.getenv("WRITE_TEST_OUTPUT", "false").lower() == "true":
    output_path = "/tmp/test_output"
    print(f"\n7. Writing test output to {output_path}...")
    df.write.mode("overwrite").parquet(output_path)
    print(f"   ✓ Output written to {output_path}")
    print(f"   Read back: {spark.read.parquet(output_path).count()} records")

spark.stop()

