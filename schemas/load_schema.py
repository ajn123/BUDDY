"""
Helper module to load schema definitions from JSON files.
Used by Glue ETL scripts to get table schemas.
"""
import json
import os
from pathlib import Path
from pyspark.sql.types import (
    StructType, StructField, StringType, IntegerType, TimestampType
)


def get_schema_file_path(schema_name: str = "questions-schema.json") -> str:
    """Get the absolute path to a schema file."""
    # Get the directory where this file is located
    current_dir = Path(__file__).parent
    schema_path = current_dir / schema_name
    return str(schema_path)


def load_schema_json(schema_name: str = "questions-schema.json") -> dict:
    """Load a schema JSON file and return as a dictionary."""
    schema_path = get_schema_file_path(schema_name)
    with open(schema_path, 'r') as f:
        return json.load(f)


def get_spark_schema_from_json(schema_name: str = "questions-schema.json") -> StructType:
    """
    Convert a schema JSON definition to a PySpark StructType.
    
    Args:
        schema_name: Name of the schema JSON file (default: "questions-schema.json")
    
    Returns:
        StructType: PySpark schema definition
    """
    schema_json = load_schema_json(schema_name)
    
    # Map JSON types to PySpark types
    type_mapping = {
        "string": StringType(),
        "int": IntegerType(),
        "timestamp": TimestampType(),
    }
    
    fields = []
    for col in schema_json["columns"]:
        col_type = type_mapping.get(col["type"], StringType())
        nullable = col.get("nullable", True)
        fields.append(
            StructField(
                col["name"],
                col_type,
                nullable=nullable
            )
        )
    
    return StructType(fields)


def get_table_info(schema_name: str = "questions-schema.json") -> dict:
    """
    Get table metadata from schema JSON.
    
    Returns:
        dict: Dictionary with tableName, databaseName, description, etc.
    """
    schema_json = load_schema_json(schema_name)
    return {
        "tableName": schema_json.get("tableName"),
        "databaseName": schema_json.get("databaseName"),
        "description": schema_json.get("description"),
        "partitionKeys": schema_json.get("partitionKeys", []),
        "tableProperties": schema_json.get("tableProperties", {}),
    }

