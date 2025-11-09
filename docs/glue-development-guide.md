# Glue ETL Development & Testing Guide

This guide covers how to develop, test, and debug AWS Glue ETL jobs locally and in the cloud.

## Table of Contents

1. [Development Approaches](#development-approaches)
2. [Local Development Setup](#local-development-setup)
3. [Testing Strategies](#testing-strategies)
4. [Development Workflow](#development-workflow)
5. [Debugging Techniques](#debugging-techniques)
6. [Best Practices](#best-practices)

---

## Development Approaches

### Option 1: AWS Glue Studio (Recommended for Beginners)

**Pros:**
- Visual interface
- Built-in code editor
- Test runs with sample data
- No local setup required

**Cons:**
- Limited to AWS console
- Can be slower for iteration

**How to Use:**
1. Go to AWS Glue Console → Glue Studio
2. Create a new job or edit existing
3. Use the visual editor or code editor
4. Test with sample data
5. Save and deploy

### Option 2: Local PySpark Development (Recommended for Advanced)

**Pros:**
- Fast iteration
- Full IDE support
- Unit testing
- Version control friendly

**Cons:**
- Requires local setup
- Some Glue-specific features may differ

**How to Use:**
- See [Local Development Setup](#local-development-setup) below

### Option 3: Hybrid Approach (Recommended)

**Best of both worlds:**
- Develop and test locally with PySpark
- Use Glue Studio for final validation
- Deploy via infrastructure as code

---

## Local Development Setup

### Prerequisites

```bash
# Install Python 3.9+ (Glue 4.0 uses Python 3.9)
python3 --version

# Install PySpark and dependencies
pip install pyspark==3.3.0
pip install boto3
pip install pytest  # For testing
```

### Project Structure

```
glue/
├── raw-to-iceberg.py          # Production script
├── test/
│   ├── __init__.py
│   ├── test_raw_to_iceberg.py # Unit tests
│   └── fixtures/              # Test data
│       └── sample_raw.txt
└── local_dev.py               # Local development wrapper
```

### Local Development Wrapper

Create `glue/local_dev.py` to run Glue scripts locally:

```python
#!/usr/bin/env python3
"""
Local development wrapper for Glue ETL jobs.
Simulates Glue environment for local testing.
"""

import sys
import os
from pyspark.sql import SparkSession
from pyspark.context import SparkContext
from pyspark.sql.types import *

# Mock AWS Glue imports for local development
class MockGlueContext:
    def __init__(self, spark_context):
        self.spark_session = spark_context._jvm.SparkSession.builder().getOrCreate()
        self.spark_session = SparkSession.builder.getOrCreate()

class MockJob:
    def __init__(self, glue_context):
        self.glue_context = glue_context
    
    def init(self, job_name, args):
        print(f"Initializing job: {job_name}")
        print(f"Arguments: {args}")
    
    def commit(self):
        print("Job committed successfully")

# Set up local Spark session
spark = SparkSession.builder \
    .appName("LocalGlueDev") \
    .master("local[*]") \
    .config("spark.sql.warehouse.dir", "/tmp/spark-warehouse") \
    .getOrCreate()

sc = spark.sparkContext
glueContext = MockGlueContext(sc)
job = MockJob(glueContext)

# Mock getResolvedOptions
def getResolvedOptions(args, required_keys):
    """Mock getResolvedOptions for local testing"""
    # Use environment variables or defaults
    result = {}
    for key in required_keys:
        env_key = key.replace('--', '').upper()
        result[key] = os.getenv(env_key, f"test_{key}")
    return result

# Import and run the actual Glue script
if __name__ == "__main__":
    # Set test arguments
    os.environ['JOB_NAME'] = 'test-job'
    os.environ['S3_BUCKET'] = 'test-bucket'
    os.environ['GLUE_DATABASE'] = 'test-db'
    os.environ['GLUE_TABLE'] = 'test-table'
    
    # Import the actual script
    # Note: You'll need to modify the script to work with mocks
    print("Running local development test...")
    # exec(open('raw-to-iceberg.py').read())
```

### Simplified Local Test Script

For easier local testing, create a simplified version that doesn't require Glue:

```python
# glue/test_local.py
from pyspark.sql import SparkSession
from pyspark.sql import functions as F
from pyspark.sql.types import *
import hashlib
from datetime import datetime

# Create local Spark session
spark = SparkSession.builder \
    .appName("LocalTest") \
    .master("local[*]") \
    .getOrCreate()

# Test data
test_data = [
    ("What is Python?",),
    ("How does Spark work?",),
    ("What is a data lakehouse?",),
]

# Create test DataFrame
schema = StructType([StructField("question", StringType(), True)])
df = spark.createDataFrame(test_data, schema)

# Apply transformations (same logic as Glue script)
def process_question(question):
    question_id = hashlib.sha256(question.encode()).hexdigest()[:16]
    now = datetime.now()
    return {
        "question_id": question_id,
        "question": question,
        "processed_at": now,
        "year": now.year,
        "month": now.month,
        "day": now.day,
    }

# Test the transformation
result = df.rdd.map(lambda row: process_question(row.question)).collect()

print("Test Results:")
for r in result:
    print(f"  {r}")

# Validate output
assert len(result) == 3, "Should process 3 questions"
assert all("question_id" in r for r in result), "All records should have question_id"

print("✓ All tests passed!")
```

---

## Testing Strategies

### 1. Unit Testing

Test individual functions without Spark:

```python
# glue/test/test_raw_to_iceberg.py
import pytest
import hashlib
from datetime import datetime
import sys
sys.path.insert(0, '../')

# Import the processing function (extract from main script)
def process_question(question_text):
    """Extracted processing logic"""
    question_id = hashlib.sha256(question_text.encode()).hexdigest()[:16]
    now = datetime.now()
    return {
        "question_id": question_id,
        "question": question_text.strip(),
        "processed_at": now,
        "year": now.year,
        "month": now.month,
        "day": now.day,
    }

def test_process_question():
    """Test question processing logic"""
    result = process_question("What is Python?")
    
    assert "question_id" in result
    assert result["question"] == "What is Python?"
    assert len(result["question_id"]) == 16
    assert result["year"] == datetime.now().year

def test_process_empty_question():
    """Test handling of empty questions"""
    result = process_question("   ")
    
    assert result["question"] == ""
    assert "question_id" in result

if __name__ == "__main__":
    pytest.main([__file__, "-v"])
```

### 2. Integration Testing with PySpark

Test with actual Spark:

```python
# glue/test/test_integration.py
import pytest
from pyspark.sql import SparkSession
from pyspark.sql.types import *
import sys
sys.path.insert(0, '../')

@pytest.fixture(scope="session")
def spark():
    """Create Spark session for testing"""
    return SparkSession.builder \
        .appName("Test") \
        .master("local[*]") \
        .getOrCreate()

def test_read_raw_files(spark):
    """Test reading raw files"""
    # Create test data
    test_data = [("file1.txt", "Question 1"), ("file2.txt", "Question 2")]
    rdd = spark.sparkContext.parallelize(test_data)
    
    # Process
    processed = rdd.map(lambda x: (x[0], x[1].strip()))
    results = processed.collect()
    
    assert len(results) == 2
    assert results[0][1] == "Question 1"

def test_schema_validation(spark):
    """Test schema creation and validation"""
    schema = StructType([
        StructField("question_id", StringType(), True),
        StructField("question", StringType(), True),
        StructField("year", IntegerType(), True),
    ])
    
    data = [("id1", "Q1", 2025), ("id2", "Q2", 2025)]
    df = spark.createDataFrame(data, schema)
    
    assert df.count() == 2
    assert len(df.columns) == 3
    assert "question_id" in df.columns
```

### 3. Sample Data Testing

Create test fixtures:

```python
# glue/test/fixtures/create_sample_data.py
"""Create sample data for testing"""

import os

# Create sample raw files
os.makedirs("glue/test/fixtures/raw", exist_ok=True)

sample_files = [
    ("question1.txt", "What is machine learning?"),
    ("question2.txt", "How does a neural network work?"),
    ("question3.txt", "What is the difference between AI and ML?"),
]

for filename, content in sample_files:
    with open(f"glue/test/fixtures/raw/{filename}", "w") as f:
        f.write(content)

print("Sample data created!")
```

### 4. Mock S3 Testing

Test S3 operations locally:

```python
# glue/test/test_s3_operations.py
import pytest
from moto import mock_s3
import boto3

@mock_s3
def test_s3_read():
    """Test reading from S3 (mocked)"""
    # Create mock S3
    s3 = boto3.client('s3', region_name='us-east-1')
    s3.create_bucket(Bucket='test-bucket')
    s3.put_object(Bucket='test-bucket', Key='raw/test.txt', Body='Test question')
    
    # Test reading
    obj = s3.get_object(Bucket='test-bucket', Key='raw/test.txt')
    content = obj['Body'].read().decode('utf-8')
    
    assert content == 'Test question'
```

---

## Development Workflow

### Quick Iteration Workflow

1. **Edit Script Locally**
   ```bash
   # Edit your Glue script
   code glue/raw-to-iceberg.py
   ```

2. **Test Locally**
   ```bash
   # Run unit tests
   cd glue/test
   python -m pytest test_raw_to_iceberg.py -v
   
   # Run integration tests
   python -m pytest test_integration.py -v
   
   # Run local Spark test
   python ../test_local.py
   ```

3. **Sync to S3** (using existing script)
   ```bash
   # From packages/scripts
   cd packages/scripts
   npm run sync:glue
   
   # Or manually
   aws s3 cp ../../glue/raw-to-iceberg.py s3://BUDDYBucket/glue/raw-to-iceberg.py
   ```

4. **Test in AWS**
   ```bash
   # Run Glue job
   aws glue start-job-run \
     --job-name buddy-raw-to-iceberg \
     --arguments '{
       "--S3_BUCKET": "BUDDYBucket",
       "--GLUE_DATABASE": "buddysystem",
       "--GLUE_TABLE": "questions"
     }'
   
   # Monitor
   aws glue get-job-run \
     --job-name buddy-raw-to-iceberg \
     --run-id <run-id>
   ```

5. **Check Logs**
   ```bash
   # View CloudWatch logs
   aws logs tail /aws-glue/jobs/output --follow
   ```

### Using Glue Studio for Testing

1. **Open Glue Studio**
   - AWS Console → Glue → Glue Studio
   - Select your job

2. **Edit Script**
   - Use the code editor
   - Make your changes

3. **Test Run**
   - Click "Run" button
   - Select sample data or use job bookmark
   - Review results

4. **Save**
   - Save script (updates S3 automatically)
   - Or download and commit to git

---

## Debugging Techniques

### 1. Add Debug Logging

```python
# Add extensive logging
import logging
logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

# In your script
logger.info(f"Processing {len(raw_rdd.collect())} files")
logger.debug(f"Schema columns: {schema_column_names}")
logger.error(f"Error processing: {e}", exc_info=True)
```

### 2. Use Print Statements

```python
# Print intermediate results
print(f"DEBUG: Raw RDD count: {raw_rdd.count()}")
print(f"DEBUG: Schema: {schema_column_names}")
print(f"DEBUG: Sample data: {processed_df.take(1)}")
```

### 3. Check DataFrames

```python
# Show schema
processed_df.printSchema()

# Show sample data
processed_df.show(10, truncate=False)

# Show statistics
processed_df.describe().show()

# Check for nulls
from pyspark.sql.functions import col, isnan, when, count
processed_df.select([count(when(col(c).isNull(), c)).alias(c) for c in processed_df.columns]).show()
```

### 4. Use Spark UI

Enable Spark UI in Glue:

```python
# In Glue job arguments
"--enable-spark-ui": "true",
"--spark-event-logs-path": "s3://bucket/glue/spark-logs/",
```

Access via:
- AWS Glue Console → Job runs → Spark UI

### 5. Test with Small Data

```python
# Limit data for testing
raw_rdd = spark.sparkContext.wholeTextFiles(raw_path).take(5)  # Only 5 files
raw_rdd = spark.sparkContext.parallelize(raw_rdd)
```

### 6. Validate Before Writing

```python
# Validate DataFrame before writing
print(f"Records to write: {processed_df.count()}")
print(f"Schema: {processed_df.schema}")

# Check for required columns
required_cols = ["question_id", "question", "year", "month", "day"]
missing_cols = [col for col in required_cols if col not in processed_df.columns]
if missing_cols:
    raise ValueError(f"Missing required columns: {missing_cols}")

# Check data types
for col_name in required_cols:
    actual_type = str(processed_df.schema[col_name].dataType)
    print(f"{col_name}: {actual_type}")
```

---

## Best Practices

### 1. Development Environment

```bash
# Use virtual environment
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements-dev.txt
```

Create `requirements-dev.txt`:
```
pyspark==3.3.0
boto3>=1.26.0
pytest>=7.0.0
moto>=4.0.0  # For S3 mocking
```

### 2. Code Organization

```python
# Extract reusable functions
def process_question(row, schema_cols, col_names):
    """Process a single question - can be unit tested"""
    # ... processing logic
    return result

# Separate concerns
def read_raw_data(spark, bucket, path):
    """Read raw data - can be tested independently"""
    return spark.sparkContext.wholeTextFiles(f"s3://{bucket}/{path}")

def transform_data(raw_rdd, schema):
    """Transform data - can be tested independently"""
    return raw_rdd.map(lambda row: process_question(row, ...))
```

### 3. Error Handling

```python
try:
    table_df = spark.table(iceberg_table)
    table_schema = table_df.schema
except Exception as e:
    logger.error(f"Error reading table: {e}", exc_info=True)
    # Fallback logic
    table_schema = get_fallback_schema()
```

### 4. Configuration Management

```python
# Use environment variables or job arguments
import os

BUCKET = os.getenv('S3_BUCKET', args.get('S3_BUCKET'))
DATABASE = os.getenv('GLUE_DATABASE', args.get('GLUE_DATABASE'))
TABLE = os.getenv('GLUE_TABLE', args.get('GLUE_TABLE'))

# Validate required config
required_config = ['BUCKET', 'DATABASE', 'TABLE']
missing = [k for k in required_config if not locals().get(k)]
if missing:
    raise ValueError(f"Missing required configuration: {missing}")
```

### 5. Testing Checklist

Before deploying:

- [ ] Unit tests pass
- [ ] Integration tests pass
- [ ] Schema validation works
- [ ] Error handling tested
- [ ] Tested with sample data
- [ ] Tested with empty data
- [ ] Tested with malformed data
- [ ] Logging added
- [ ] Code reviewed
- [ ] Documentation updated

---

## Example: Complete Test Suite

```python
# glue/test/test_complete.py
import pytest
from pyspark.sql import SparkSession
from pyspark.sql.types import *
import sys
import os

# Add parent directory to path
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

@pytest.fixture(scope="session")
def spark():
    return SparkSession.builder \
        .appName("GlueTests") \
        .master("local[*]") \
        .getOrCreate()

def test_end_to_end(spark):
    """End-to-end test of the processing pipeline"""
    # Create test data
    test_data = [
        ("s3://bucket/raw/q1.txt", "What is Python?"),
        ("s3://bucket/raw/q2.txt", "How does Spark work?"),
    ]
    
    rdd = spark.sparkContext.parallelize(test_data)
    
    # Apply transformations (simplified version)
    processed = rdd.map(lambda x: {
        "question": x[1],
        "source_file": x[0],
    })
    
    # Create DataFrame
    schema = StructType([
        StructField("question", StringType(), True),
        StructField("source_file", StringType(), True),
    ])
    
    df = spark.createDataFrame(processed.collect(), schema)
    
    # Validate
    assert df.count() == 2
    assert "question" in df.columns
    assert df.filter(df.question.contains("Python")).count() == 1

if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])
```

---

## Quick Reference

### Run Tests
```bash
# All tests
pytest glue/test/ -v

# Specific test
pytest glue/test/test_raw_to_iceberg.py::test_process_question -v

# With coverage
pytest glue/test/ --cov=glue --cov-report=html
```

### Sync Script to S3
```bash
cd packages/scripts
npm run sync:glue
```

### Run Glue Job
```bash
aws glue start-job-run --job-name buddy-raw-to-iceberg
```

### View Logs
```bash
aws logs tail /aws-glue/jobs/output --follow
```

### Check Job Status
```bash
aws glue get-job-run --job-name buddy-raw-to-iceberg --run-id <id>
```

---

## Resources

- [AWS Glue Developer Guide](https://docs.aws.amazon.com/glue/)
- [PySpark Documentation](https://spark.apache.org/docs/latest/api/python/)
- [pytest Documentation](https://docs.pytest.org/)
- [Glue Studio User Guide](https://docs.aws.amazon.com/glue/latest/ug/glue-studio.html)

