#!/usr/bin/env python3
"""
Create Iceberg tables using pyiceberg (iceberg-aws library)

This script uses the pyiceberg library to properly create Iceberg tables
in AWS Glue Data Catalog with the correct metadata location.

Usage:
    python scripts/create-iceberg-table.py <schema-file> [--database <database>] [--bucket <bucket>]
"""

import json
import sys
import os
import argparse
from pathlib import Path

try:
    from pyiceberg.catalog import load_catalog
    from pyiceberg.schema import Schema
    from pyiceberg.table import Table
    from pyiceberg.typedef import Record
    from pyiceberg.types import (
        NestedField, StringType, IntegerType, LongType, DoubleType,
        BooleanType, TimestampType, DateType, DecimalType
    )
except ImportError:
    print("ERROR: pyiceberg is not installed. Install it with:")
    print("  pip install pyiceberg[aws]")
    sys.exit(1)


def load_schema_json(schema_file: str) -> dict:
    """Load schema JSON file"""
    schema_path = Path(schema_file)
    if not schema_path.exists():
        # Try relative to project root
        project_root = Path(__file__).parent.parent
        schema_path = project_root / "schemas" / schema_file
        if not schema_path.exists():
            raise FileNotFoundError(f"Schema file not found: {schema_file}")
    
    with open(schema_path, 'r') as f:
        return json.load(f)


def convert_type_to_iceberg(glue_type: str) -> type:
    """Convert Glue/Athena type to PyIceberg type"""
    type_mapping = {
        "string": StringType,
        "varchar": StringType,
        "int": IntegerType,
        "integer": IntegerType,
        "bigint": LongType,
        "long": LongType,
        "double": DoubleType,
        "float": DoubleType,
        "boolean": BooleanType,
        "bool": BooleanType,
        "timestamp": TimestampType,
        "date": DateType,
    }
    
    # Handle complex types
    if glue_type.startswith("decimal"):
        return DecimalType(38, 10)  # Default precision/scale
    
    base_type = glue_type.lower().split("(")[0].strip()
    return type_mapping.get(base_type, StringType)


def create_iceberg_schema(schema_def: dict) -> Schema:
    """Create PyIceberg Schema from schema definition"""
    fields = []
    
    for col in schema_def.get("columns", []):
        col_type = convert_type_to_iceberg(col["type"])
        nullable = col.get("nullable", True)
        
        field = NestedField(
            field_id=len(fields) + 1,
            name=col["name"],
            field_type=col_type(),
            required=not nullable,
            doc=col.get("comment", "")
        )
        fields.append(field)
    
    return Schema(*fields)


def create_iceberg_table(
    schema_file: str,
    database: str,
    bucket: str,
    region: str = "us-east-1"
):
    """Create an Iceberg table using pyiceberg"""
    
    # Load schema definition
    schema_def = load_schema_json(schema_file)
    table_name = schema_def["tableName"]
    
    print(f"\nCreating Iceberg table: {database}.{table_name}")
    print(f"Schema file: {schema_file}")
    print(f"Bucket: {bucket}")
    print(f"Region: {region}\n")
    
    # Configure catalog
    catalog_properties = {
        "type": "glue",
        "warehouse": f"s3://{bucket}/processed/{table_name}/",
        "s3.region": region,
    }
    
    # Load catalog
    catalog = load_catalog("glue", **catalog_properties)
    
    # Create Iceberg schema
    iceberg_schema = create_iceberg_schema(schema_def)
    
    # Table location
    table_location = f"s3://{bucket}/processed/{table_name}/"
    
    # Partition spec (if partition keys exist)
    partition_spec = None
    partition_keys = schema_def.get("partitionKeys", [])
    if partition_keys:
        from pyiceberg.partitioning import PartitionSpec, PartitionField
        from pyiceberg.transforms import IdentityTransform
        
        partition_fields = []
        for i, pk in enumerate(partition_keys):
            # Find the field ID for this partition key
            field_id = None
            for j, col in enumerate(schema_def.get("columns", [])):
                if col["name"] == pk["name"]:
                    field_id = j + 1
                    break
            
            if field_id:
                partition_fields.append(
                    PartitionField(
                        source_id=field_id,
                        field_id=1000 + i,  # Partition field IDs start at 1000
                        name=pk["name"],
                        transform=IdentityTransform()
                    )
                )
        
        if partition_fields:
            partition_spec = PartitionSpec(*partition_fields)
    
    # Table properties
    table_properties = {
        "write.target-file-size-bytes": "536870912",  # 512MB
        "write.parquet.compression-codec": schema_def.get("tableProperties", {}).get("compressionType", "snappy"),
        "write.parquet.row-group-size-bytes": "134217728",  # 128MB
        "write.parquet.page-size-bytes": "1048576",  # 1MB
    }
    
    # Create the table
    try:
        table = catalog.create_table(
            identifier=(database, table_name),
            schema=iceberg_schema,
            location=table_location,
            partition_spec=partition_spec,
            properties=table_properties
        )
        
        print(f"✓ Iceberg table created successfully!")
        print(f"  Table: {database}.{table_name}")
        print(f"  Location: {table_location}")
        print(f"  Metadata location: {table.metadata_location()}")
        
        return table
        
    except Exception as e:
        if "already exists" in str(e).lower() or "EntityAlreadyExistsException" in str(e):
            print(f"⚠ Table {database}.{table_name} already exists")
            print(f"  To recreate it, first drop it: DROP TABLE {database}.{table_name};")
            return None
        else:
            print(f"✗ Error creating table: {e}")
            raise


def main():
    parser = argparse.ArgumentParser(description="Create Iceberg table using pyiceberg")
    parser.add_argument("schema_file", help="Schema JSON file (e.g., questions-schema.json)")
    parser.add_argument("--database", default="buddysystem", help="Database name")
    parser.add_argument("--bucket", help="S3 bucket name (required)")
    parser.add_argument("--region", default="us-east-1", help="AWS region")
    
    args = parser.parse_args()
    
    if not args.bucket:
        print("ERROR: --bucket is required")
        sys.exit(1)
    
    try:
        create_iceberg_table(
            schema_file=args.schema_file,
            database=args.database,
            bucket=args.bucket,
            region=args.region
        )
    except Exception as e:
        print(f"\n✗ Failed to create table: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()

