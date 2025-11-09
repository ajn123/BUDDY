import sys
from awsglue.transforms import *
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from awsglue.context import GlueContext
from awsglue.job import Job
from pyspark.sql import functions as F
from pyspark.sql.types import *
from pyspark.ml.feature import Tokenizer, HashingTF, IDF
from pyspark.ml import Pipeline
import hashlib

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

print(f"Generating ML features: {source_iceberg_table} -> {target_iceberg_table}")

# Step 1: Read from processed (Silver) layer
print(f"\nReading from processed table: {source_iceberg_table}")
processed_df = spark.table(source_iceberg_table)

# Step 2: Extract text features for ML
print("\nExtracting text features...")

# Basic text features
features_df = processed_df.select(
    "question_id",
    "question",
    "year",
    "month",
    "day",
    "processed_at"
).withColumn(
    "question_length", 
    F.length(F.col("question"))
).withColumn(
    "word_count", 
    F.size(F.split(F.col("question"), " "))
).withColumn(
    "char_count", 
    F.length(F.col("question"))
).withColumn(
    "has_question_mark", 
    F.when(F.col("question").contains("?"), 1).otherwise(0)
).withColumn(
    "question_hash", 
    F.sha2(F.col("question"), 256)
).withColumn(
    "created_at", 
    F.current_timestamp()
)

# Step 3: Generate simple embeddings (TF-IDF vectors)
# Note: For production, use proper embedding models (e.g., sentence-transformers)
print("\nGenerating TF-IDF features...")

# Tokenize questions
tokenizer = Tokenizer(inputCol="question", outputCol="words")
words_df = tokenizer.transform(features_df)

# Calculate TF-IDF
hashing_tf = HashingTF(inputCol="words", outputCol="raw_features", numFeatures=100)
tf_df = hashing_tf.transform(words_df)

idf = IDF(inputCol="raw_features", outputCol="features")
idf_model = idf.fit(tf_df)
tfidf_df = idf_model.transform(tf_df)

# Convert vector to array for storage
from pyspark.ml.functions import vector_to_array

ml_features_df = tfidf_df.select(
    "question_id",
    "question",
    "question_length",
    "word_count",
    "char_count",
    "has_question_mark",
    "question_hash",
    "year",
    "month",
    "day",
    "processed_at",
    "created_at",
    vector_to_array("features").alias("embedding")
)

print(f"\nGenerated features for {ml_features_df.count()} records")

# Step 4: Write to curated ML features table
print(f"\nWriting to ML features table: {target_iceberg_table}")

ml_features_df.write \
    .format("iceberg") \
    .mode("append") \
    .option("write-mode", "append") \
    .saveAsTable(target_iceberg_table)

print(f"Successfully wrote {ml_features_df.count()} records to {target_iceberg_table}")

job.commit()

