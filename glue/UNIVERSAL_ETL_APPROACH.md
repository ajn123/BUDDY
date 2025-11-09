# Universal ETL Approach - Design Document

## Goal
Create a single Python ETL script that can process data for **any table** using **any schema**, with minimal configuration.

## Core Principles

### 1. **Schema-Driven Everything**
- Schema JSON file defines:
  - Column names, types, nullability
  - Partition columns
  - Primary key (for deduplication)
  - Table name and database
  - Optional: ETL configuration (input path, transformations, etc.)

### 2. **Convention-Based Defaults**
- Default paths based on table name
- Auto-detect primary key from schema
- Standard partition strategy (year/month/day)
- But allow overrides in schema

### 3. **Input Format Flexibility**
Support multiple input formats:
- **JSON** (most common) - `spark.read.json()`
- **Text files** - `wholeTextFiles()` with custom parser
- **CSV** - `spark.read.csv()` with schema
- **Parquet** - `spark.read.parquet()` (for transformations)

### 4. **Generic Processing Pipeline**
```
Input → Schema Mapping → Transformations → Validation → Deduplication → Output
```

## Design Approach

### Option A: **Single Script with Format Detection** (Recommended)
One script that:
1. Detects input format from file extensions or config
2. Reads using appropriate Spark reader
3. Applies schema mapping
4. Writes to output

**Pros:**
- One script to maintain
- Consistent behavior
- Easy to extend

**Cons:**
- More complex logic
- Need to handle all formats

### Option B: **Base Class + Format-Specific Implementations**
Abstract base class with:
- `JsonETL`, `TextETL`, `CsvETL` subclasses

**Pros:**
- Clean separation
- Easy to add new formats

**Cons:**
- More files
- More complex

### Option C: **Plugin Architecture**
Core script + format plugins

**Pros:**
- Very extensible

**Cons:**
- Over-engineered for current needs

## Recommended: Option A with Format Detection

### Architecture

```
universal-etl.py
├── Schema Loading
│   ├── From Glue Data Catalog (if table exists)
│   └── From JSON file (if table doesn't exist)
│
├── Input Format Detection
│   ├── Check file extensions in S3 path
│   ├── Check schema.etl.inputFormat config
│   └── Default to JSON
│
├── Data Reading
│   ├── JSON: spark.read.schema().json()
│   ├── Text: wholeTextFiles() + custom parser
│   ├── CSV: spark.read.schema().csv()
│   └── Parquet: spark.read.parquet()
│
├── Schema Mapping
│   ├── Direct field mapping
│   ├── Field transformations (from config)
│   └── Computed fields (timestamps, partitions)
│
├── Data Validation
│   ├── Required fields check
│   ├── Type validation
│   └── Business rule validation (optional)
│
├── Deduplication
│   ├── Auto-detect primary key
│   └── Filter existing records
│
└── Output Writing
    ├── Partitioned Parquet
    └── Register in Glue
```

## Schema JSON Structure (Extended)

```json
{
  "tableName": "users",
  "databaseName": "buddysystem",
  "columns": [...],
  "partitionKeys": [...],
  "etl": {
    "inputFormat": "json",  // json, text, csv, parquet
    "inputPath": "s3://bucket/raw/users/*.json",  // Optional: override convention
    "primaryKey": "user_id",  // Optional: auto-detect if not specified
    "columnMapping": {  // Optional: JSON field -> schema field
      "email_address": "email",
      "user_name": "username"
    },
    "transformations": {  // Optional: field-level transformations
      "created_at": "to_timestamp(col('created_at'))",
      "full_name": "concat(col('first_name'), lit(' '), col('last_name'))"
    },
    "computedFields": {  // Optional: fields computed from functions
      "year": "year(current_timestamp())",
      "month": "month(current_timestamp())"
    },
    "textParser": {  // For text files only
      "type": "line_by_line",  // or "whole_file", "regex", "json_lines"
      "fieldExtractor": "regex",  // How to extract fields from text
      "pattern": "^(.*?)\\t(.*?)$"  // Example: tab-separated
    }
  }
}
```

## Implementation Strategy

### Phase 1: Core Generic ETL (JSON Only)
1. Load schema from Glue or JSON
2. Read JSON files with schema
3. Map columns
4. Add partitions
5. Deduplicate
6. Write Parquet
7. Register table

### Phase 2: Add Format Support
1. Detect input format
2. Add text file reader
3. Add CSV reader
4. Add custom parsers

### Phase 3: Add Transformations
1. Support column mappings
2. Support computed fields
3. Support field transformations

### Phase 4: Advanced Features
1. Data validation rules
2. Error handling and retry
3. Metrics and logging

## Key Functions Needed

```python
def load_schema(bucket, database, table_name):
    """Load schema from Glue or JSON file"""
    
def detect_input_format(schema_json, input_path):
    """Detect input format from config or file extensions"""
    
def read_data(spark, input_path, input_format, schema):
    """Read data based on format"""
    
def map_columns(df, schema_json):
    """Map input columns to schema columns"""
    
def apply_transformations(df, schema_json):
    """Apply field transformations"""
    
def add_computed_fields(df, schema_json):
    """Add computed fields like partitions"""
    
def deduplicate(df, schema_json, existing_table):
    """Remove duplicates based on primary key"""
    
def write_output(df, schema_json, output_path):
    """Write partitioned Parquet and register table"""
```

## Handling Different Input Formats

### JSON Files
```python
df = spark.read.schema(schema).json(path)
```

### Text Files
```python
# Option 1: Whole file = one record
rdd = spark.sparkContext.wholeTextFiles(path)
df = rdd.map(parse_text_file).toDF(schema)

# Option 2: Line-by-line
df = spark.read.text(path)
df = df.select(parse_text_line(df.value).alias("parsed"))
```

### CSV Files
```python
df = spark.read.schema(schema).option("header", "true").csv(path)
```

### Parquet Files
```python
df = spark.read.parquet(path)
# Then apply schema mapping
```

## Challenges & Solutions

### Challenge 1: Different Input Structures
**Solution**: Schema defines expected output, mapping handles input differences

### Challenge 2: Text File Parsing
**Solution**: Configurable parser in schema.etl.textParser

### Challenge 3: Complex Transformations
**Solution**: Support Spark SQL expressions in transformations config

### Challenge 4: Performance
**Solution**: Use Spark optimizations, partition early, filter early

### Challenge 5: Error Handling
**Solution**: PERMISSIVE mode, corrupt record handling, validation

## Example Usage

### Simple JSON Table
```bash
python universal-etl.py \
  --S3_BUCKET=my-bucket \
  --GLUE_DATABASE=buddysystem \
  --GLUE_TABLE=users
```

### Text File Table
```json
{
  "etl": {
    "inputFormat": "text",
    "textParser": {
      "type": "whole_file",
      "fieldMapping": {
        "content": "question"
      }
    }
  }
}
```

### CSV Table
```json
{
  "etl": {
    "inputFormat": "csv",
    "inputPath": "s3://bucket/raw/data/*.csv"
  }
}
```

## Migration Path

1. **Start with JSON-only** (like json-to-table.py)
2. **Add format detection**
3. **Add text file support** (for questions table)
4. **Add CSV support** (if needed)
5. **Add transformations** (if needed)

## Benefits

- ✅ One script for all tables
- ✅ Consistent processing
- ✅ Easy to add new tables
- ✅ Supports multiple input formats
- ✅ Schema-driven configuration
- ✅ Maintainable and extensible

## Next Steps

1. Create `universal-etl.py` based on `json-to-table.py`
2. Add format detection logic
3. Add text file reader
4. Test with existing tables
5. Migrate old scripts to use universal ETL

