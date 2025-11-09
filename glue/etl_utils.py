"""
Utility functions for convention-based ETL processing.
"""
import json
import os
from pyspark.sql.types import *
from pyspark.sql.functions import col, lit, year, month, dayofmonth, current_timestamp, to_timestamp, when


def load_schema_from_glue(spark, database, table_name):
    """
    Load schema from existing Glue Data Catalog table.
    
    Args:
        spark: SparkSession
        database: Database name
        table_name: Table name
    
    Returns:
        dict: Schema JSON in our format, or None if table doesn't exist
    """
    full_table_name = f"{database}.{table_name}"
    
    try:
        # Try to read the table to get its schema
        df = spark.table(full_table_name)
        schema = df.schema
        
        # Convert Spark schema to our JSON format
        columns = []
        partition_cols = []
        
        # Get partition columns from table metadata
        try:
            table_info = spark.sql(f"DESCRIBE TABLE EXTENDED {full_table_name}").collect()
            partition_info = None
            for row in table_info:
                if row[0] == "# Partition Information":
                    partition_info = True
                elif partition_info and row[0] and not row[0].startswith("#"):
                    if row[0] not in [col.name for col in schema.fields]:
                        # This is a partition column
                        partition_cols.append({
                            "name": row[0],
                            "type": row[1].lower() if row[1] else "int"
                        })
        except Exception as e:
            print(f"Could not get partition info: {e}")
            # Fallback: check if year, month, day exist
            for field in schema.fields:
                if field.name in ["year", "month", "day"]:
                    partition_cols.append({
                        "name": field.name,
                        "type": "int"
                    })
        
        # Convert all fields to our column format
        for field in schema.fields:
            # Map Spark types to our type strings
            spark_type_str = str(field.dataType)
            if 'StringType' in spark_type_str:
                col_type = "string"
            elif 'IntegerType' in spark_type_str:
                col_type = "int"
            elif 'TimestampType' in spark_type_str:
                col_type = "timestamp"
            elif 'BooleanType' in spark_type_str:
                col_type = "boolean"
            elif 'DoubleType' in spark_type_str:
                col_type = "double"
            elif 'LongType' in spark_type_str:
                col_type = "long"
            else:
                col_type = "string"
            
            columns.append({
                "name": field.name,
                "type": col_type,
                "nullable": field.nullable
            })
        
        schema_json = {
            "tableName": table_name,
            "databaseName": database,
            "columns": columns,
            "partitionKeys": partition_cols if partition_cols else [
                {"name": "year", "type": "int"},
                {"name": "month", "type": "int"},
                {"name": "day", "type": "int"}
            ]
        }
        
        print(f"Loaded schema from Glue Data Catalog: {full_table_name}")
        print(f"Found {len(columns)} columns, {len(partition_cols)} partition columns")
        return schema_json
        
    except Exception as e:
        error_msg = str(e)
        if "Table or view not found" in error_msg or "does not exist" in error_msg.lower():
            print(f"Table {full_table_name} does not exist in Glue Data Catalog")
            return None
        else:
            print(f"Error reading schema from Glue: {e}")
            return None


def load_schema(schema_path, bucket=None):
    """
    Load schema JSON from S3 or local file.
    
    Args:
        schema_path: Path to schema file (S3 path or local path)
        bucket: S3 bucket name (if schema_path is relative)
    
    Returns:
        dict: Schema JSON
    """
    schema_json = None
    
    # Try to load from S3 if path is provided
    if schema_path.startswith("s3://"):
        try:
            import boto3
            s3 = boto3.client('s3')
            bucket_name = schema_path.split("s3://")[1].split("/")[0]
            key = "/".join(schema_path.split("s3://")[1].split("/")[1:])
            response = s3.get_object(Bucket=bucket_name, Key=key)
            schema_json = json.loads(response['Body'].read().decode('utf-8'))
            print(f"Loaded schema from S3: {schema_path}")
        except Exception as e:
            print(f"Could not load schema from S3 {schema_path}: {e}")
    
    # Try to load from local file (for development/testing)
    if schema_json is None:
        try:
            # Try relative path from script location
            script_dir = os.path.dirname(os.path.abspath(__file__))
            local_schema_path = os.path.join(script_dir, "..", schema_path)
            if os.path.exists(local_schema_path):
                with open(local_schema_path, 'r') as f:
                    schema_json = json.load(f)
                print(f"Loaded schema from local file: {local_schema_path}")
        except Exception as e:
            print(f"Could not load schema from local file: {e}")
    
    if schema_json is None:
        raise ValueError(f"Could not load schema from {schema_path}")
    
    return schema_json


def get_spark_type(schema_type):
    """Convert schema type string to Spark type."""
    type_mapping = {
        "string": StringType(),
        "int": IntegerType(),
        "integer": IntegerType(),
        "timestamp": TimestampType(),
        "boolean": BooleanType(),
        "double": DoubleType(),
        "float": FloatType(),
        "long": LongType(),
    }
    return type_mapping.get(schema_type.lower(), StringType())


def get_default_value(schema_type):
    """Get default value for a schema type."""
    type_defaults = {
        "string": "",
        "int": 0,
        "integer": 0,
        "timestamp": None,  # Will use current_timestamp() in computed fields
        "boolean": False,
        "double": 0.0,
        "float": 0.0,
        "long": 0,
    }
    return type_defaults.get(schema_type.lower(), None)


def find_primary_key(schema_json, table_name):
    """
    Find primary key column using convention-based priority:
    1. {table_name}_id
    2. id
    3. First non-nullable column
    4. First column
    """
    columns = schema_json.get("columns", [])
    
    if not columns:
        raise ValueError("Schema has no columns")
    
    # Priority 1: {table}_id
    table_id_col = f"{table_name}_id"
    for col_def in columns:
        if col_def["name"] == table_id_col and not col_def.get("nullable", True):
            print(f"Found primary key by convention: {table_id_col}")
            return table_id_col
    
    # Priority 2: id
    for col_def in columns:
        if col_def["name"] == "id" and not col_def.get("nullable", True):
            print(f"Found primary key by convention: id")
            return "id"
    
    # Priority 3: First non-nullable
    for col_def in columns:
        if not col_def.get("nullable", True):
            print(f"Found primary key: first non-nullable column {col_def['name']}")
            return col_def["name"]
    
    # Priority 4: First column
    primary_key = columns[0]["name"]
    print(f"Using first column as primary key: {primary_key}")
    return primary_key


def map_columns_to_schema(df, schema_json):
    """
    Map JSON columns to schema columns.
    - Direct match if JSON field exists
    - Use null/default if missing
    - Ignore extra JSON fields not in schema
    """
    schema_columns = schema_json.get("columns", [])
    json_columns = df.columns
    
    select_exprs = []
    
    for col_def in schema_columns:
        schema_col_name = col_def["name"]
        schema_type = col_def.get("type", "string")
        nullable = col_def.get("nullable", True)
        
        if schema_col_name in json_columns:
            # Direct match - convert type if needed
            col_expr = col(schema_col_name)
            # Convert string timestamps to timestamp type
            if schema_type.lower() == "timestamp":
                # Try to convert from ISO string format
                col_expr = when(col_expr.isNotNull(), to_timestamp(col_expr)).otherwise(lit(None))
            # Cast to expected type
            spark_type = get_spark_type(schema_type)
            if schema_type.lower() != "timestamp":  # Already handled above
                col_expr = col_expr.cast(spark_type)
            # Special handling for partition columns - ensure they're integers
            if schema_col_name in ["year", "month", "day"]:
                col_expr = col_expr.cast(IntegerType())
            select_exprs.append(col_expr.alias(schema_col_name))
        elif schema_col_name == "name" and "user_attributes" in json_columns:
            # Special case: extract name from user_attributes map
            col_expr = col("user_attributes").getItem("name")
            select_exprs.append(col_expr.alias(schema_col_name))
        else:
            # Missing column - use null or default
            spark_type = get_spark_type(schema_type)
            if not nullable:
                # Required field - use default
                default = get_default_value(schema_type)
                if default is None:
                    # For timestamps, use current_timestamp
                    if schema_type.lower() == "timestamp":
                        select_exprs.append(current_timestamp().alias(schema_col_name))
                    else:
                        select_exprs.append(lit(None).cast(spark_type).alias(schema_col_name))
                else:
                    select_exprs.append(lit(default).cast(spark_type).alias(schema_col_name))
            else:
                # Nullable field - use null
                select_exprs.append(lit(None).cast(spark_type).alias(schema_col_name))
    
    return df.select(*select_exprs)


def add_partition_columns(df, schema_json):
    """
    Add partition columns (year, month, day) if they exist in schema.
    Auto-generate from timestamp if needed.
    """
    partition_cols = ["year", "month", "day"]
    schema_columns = schema_json.get("columns", [])
    
    # Check if partition columns are in schema
    schema_has_partitions = any(
        col_def["name"] in partition_cols 
        for col_def in schema_columns
    )
    
    if not schema_has_partitions:
        return df
    
    # Check if we need to generate partition columns
    has_timestamp = any(
        col_def["name"] in ["created_at", "processed_at", "timestamp"]
        for col_def in schema_columns
    )
    
    if has_timestamp:
        # Find timestamp column
        timestamp_col = None
        for col_def in schema_columns:
            if col_def["name"] in ["created_at", "processed_at", "timestamp"]:
                timestamp_col = col_def["name"]
                break
        
        if timestamp_col and timestamp_col in df.columns:
            # Only generate partition columns if they don't exist
            # If they exist, preserve them (they should have correct values from source data)
            if "year" not in df.columns:
                df = df.withColumn("year", year(col(timestamp_col)))
                print(f"  Generated 'year' from {timestamp_col}")
            else:
                print(f"  Preserving existing 'year' column")
            if "month" not in df.columns:
                df = df.withColumn("month", month(col(timestamp_col)))
                print(f"  Generated 'month' from {timestamp_col}")
            else:
                print(f"  Preserving existing 'month' column")
            if "day" not in df.columns:
                df = df.withColumn("day", dayofmonth(col(timestamp_col)))
                print(f"  Generated 'day' from {timestamp_col}")
            else:
                print(f"  Preserving existing 'day' column")
        elif "year" not in df.columns:
            # No timestamp found, generate from current timestamp
            df = df.withColumn("year", year(current_timestamp()))
            df = df.withColumn("month", month(current_timestamp()))
            df = df.withColumn("day", dayofmonth(current_timestamp()))
            print("  Generated partition columns from current timestamp")
    
    return df


def upload_schema_to_glue(spark, schema_json, output_path):
    """
    Upload/register schema to Glue Data Catalog from JSON schema definition.
    Creates an empty table with the schema defined in the JSON file.
    
    Args:
        spark: SparkSession
        schema_json: Schema JSON dict
        output_path: S3 path where data will be stored
    
    Returns:
        bool: True if successful
    """
    table_name = schema_json.get("tableName")
    database = schema_json.get("databaseName")
    
    if not table_name or not database:
        raise ValueError("Schema JSON must contain 'tableName' and 'databaseName'")
    
    full_table_name = f"{database}.{table_name}"
    
    # Convert JSON schema to Spark StructType
    from pyspark.sql.types import StructType, StructField
    
    fields = []
    partition_col_names = []
    
    # Get partition column names
    partition_keys = schema_json.get("partitionKeys", [])
    if partition_keys:
        partition_col_names = [pk["name"] if isinstance(pk, dict) else pk for pk in partition_keys]
    else:
        # Default partition columns
        partition_col_names = ["year", "month", "day"]
    
    # Build Spark schema
    for col_def in schema_json.get("columns", []):
        col_name = col_def["name"]
        col_type = get_spark_type(col_def.get("type", "string"))
        nullable = col_def.get("nullable", True)
        
        # Skip partition columns from regular schema (they'll be added separately)
        if col_name in partition_col_names:
            continue
        
        fields.append(StructField(col_name, col_type, nullable=nullable))
    
    # Add partition columns to schema
    for col_name in partition_col_names:
        fields.append(StructField(col_name, IntegerType(), nullable=False))
    
    spark_schema = StructType(fields)
    
    # Create empty DataFrame with the schema
    empty_df = spark.createDataFrame([], spark_schema)
    
    # Register the table
    try:
        # Drop existing table if it exists
        spark.sql(f"DROP TABLE IF EXISTS {full_table_name}")
        print(f"Dropped existing table: {full_table_name}")
    except Exception as e:
        print(f"Note: Could not drop table (may not exist): {e}")
    
    # Register table using the schema
    register_glue_table(spark, full_table_name, output_path, spark_schema, partition_col_names)
    
    print(f"Successfully uploaded schema to Glue Data Catalog: {full_table_name}")
    return True


def register_glue_table(spark, table_name, output_path, schema, partition_cols):
    """
    Register table in Glue Data Catalog.
    """
    # Drop existing table if it exists
    try:
        spark.sql(f"DROP TABLE IF EXISTS {table_name}")
        print(f"Dropped existing table: {table_name}")
    except Exception as e:
        print(f"Note: Could not drop table (may not exist): {e}")
    
    # Build schema string
    schema_fields = []
    # Ensure partition_cols is a list (handle None, empty list, etc.)
    if not partition_cols:
        partition_col_names = []
    else:
        # Convert partition_cols to list of names, filtering out empty strings
        partition_col_names = [p["name"] if isinstance(p, dict) else p for p in partition_cols if p]
        # Filter out empty strings, None values, and whitespace-only strings
        partition_col_names = [p for p in partition_col_names if p and str(p).strip()]
    
    for field in schema.fields:
        # Skip partition columns from regular schema (they go in PARTITIONED BY)
        if field.name in partition_col_names:
            continue
        
        # Map Spark types to SQL types
        if 'StringType' in str(field.dataType):
            sql_type = 'STRING'
        elif 'IntegerType' in str(field.dataType):
            sql_type = 'INT'
        elif 'TimestampType' in str(field.dataType):
            sql_type = 'TIMESTAMP'
        elif 'BooleanType' in str(field.dataType):
            sql_type = 'BOOLEAN'
        elif 'DoubleType' in str(field.dataType):
            sql_type = 'DOUBLE'
        elif 'LongType' in str(field.dataType):
            sql_type = 'BIGINT'
        else:
            sql_type = 'STRING'
        
        schema_fields.append(f"  {field.name} {sql_type}")
    
    # Add partition columns to schema
    for field in schema.fields:
        if field.name in partition_col_names:
            schema_fields.append(f"  {field.name} INT")
    
    schema_str = ',\n'.join(schema_fields)
    
    # Create table - only include PARTITIONED BY if there are partition columns
    # Double-check that partition_col_names is not empty and contains valid column names
    print(f"Partition columns for table registration: {partition_col_names}")
    print(f"Number of partition columns: {len(partition_col_names) if partition_col_names else 0}")
    
    # Only create PARTITIONED BY if we have valid, non-empty partition column names
    has_valid_partitions = partition_col_names and len(partition_col_names) > 0 and all(p and str(p).strip() for p in partition_col_names)
    partition_str = ""
    
    if has_valid_partitions:
        partition_str = ', '.join(str(p).strip() for p in partition_col_names if p and str(p).strip())
        # Final safety check: ensure partition_str is not empty
        if not partition_str or not partition_str.strip():
            print("⚠ Warning: partition_str is empty, creating table without PARTITIONED BY")
            has_valid_partitions = False
            partition_str = ""
    
    # Final check: only create PARTITIONED BY if we have a valid, non-empty partition string
    if has_valid_partitions and partition_str and partition_str.strip():
        print(f"Creating table WITH partitions: {partition_str}")
        create_table_sql = f"""
        CREATE TABLE IF NOT EXISTS {table_name} (
{schema_str}
        )
        USING PARQUET
        PARTITIONED BY ({partition_str})
        LOCATION '{output_path}'
        TBLPROPERTIES (
            'classification' = 'parquet',
            'compressionType' = 'snappy'
        )
    """
    else:
        # No partition columns - create table without PARTITIONED BY clause
        print("Creating table WITHOUT partitions")
        create_table_sql = f"""
        CREATE TABLE IF NOT EXISTS {table_name} (
{schema_str}
        )
        USING PARQUET
        LOCATION '{output_path}'
        TBLPROPERTIES (
            'classification' = 'parquet',
            'compressionType' = 'snappy'
        )
    """
    
    spark.sql(create_table_sql)
    
    print(f"Successfully registered table: {table_name}")
    
    # Repair table to discover partitions
    if partition_col_names and len(partition_col_names) > 0:
        print(f"Repairing table to discover partitions: {partition_col_names}")
    try:
        spark.sql(f"MSCK REPAIR TABLE {table_name}")
            print("✓ Successfully repaired table partitions")
            
            # Verify partitions were discovered
            try:
                partitions_df = spark.sql(f"SHOW PARTITIONS {table_name}")
                partition_count = partitions_df.count()
                print(f"✓ Found {partition_count} partition(s) after repair")
                if partition_count > 0:
                    print("Sample partitions:")
                    partitions_df.show(5, truncate=False)
                else:
                    print("⚠ Warning: No partitions discovered. Data may not be visible in Athena.")
                    print(f"  Check that data exists at: {output_path}")
                    print(f"  Partition structure should be: {output_path}year=X/month=Y/day=Z/")
            except Exception as verify_error:
                print(f"⚠ Could not verify partitions: {verify_error}")
    except Exception as e:
            print(f"✗ Error repairing partitions: {e}")
            print(f"  You may need to manually run: MSCK REPAIR TABLE {table_name}")
            print(f"  Or add partitions manually if MSCK doesn't work")
    else:
        print("No partition columns - skipping partition repair")

