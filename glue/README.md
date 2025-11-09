# Processing Pipeline Guide

This guide explains how to add new processing pipelines to the data lakehouse.

## Pipeline Types

### 1. Raw → Processed (ETL)
**Purpose**: Transform raw data into cleaned, standardized format
**Location**: `glue/raw-to-*.py`
**Example**: `raw-to-iceberg.py`

### 2. Processed → Curated (Analytics)
**Purpose**: Create business-ready aggregated data
**Location**: `glue/processed-to-curated.py`
**Example**: Daily statistics, user metrics

### 3. Processed → ML Features (AI)
**Purpose**: Generate ML features and embeddings
**Location**: `glue/processed-to-ml-features.py`
**Example**: Text embeddings, feature engineering

### 4. Data Quality
**Purpose**: Validate and monitor data quality
**Location**: `glue/data-quality-*.py`
**Example**: Schema validation, anomaly detection

## Creating a New Pipeline

### Step 1: Create Glue Script

Create a new Python script in the `glue/` directory:

```python
import sys
from awsglue.transforms import *
from awsglue.utils import getResolvedOptions
from pyspark.context import SparkContext
from awsglue.context import GlueContext
from awsglue.job import Job
from pyspark.sql import functions as F

args = getResolvedOptions(sys.argv, [
    'JOB_NAME', 
    'S3_BUCKET', 
    'GLUE_DATABASE', 
    # Add your custom parameters here
])

sc = SparkContext()
glueContext = GlueContext(sc)
spark = glueContext.spark_session
job = Job(glueContext)
job.init(args['JOB_NAME'], args)

# Your processing logic here

job.commit()
```

### Step 2: Add Infrastructure

Add the Glue job to `infra/glue.ts`:

```typescript
export const myProcessingJob = new aws.glue.Job("MyProcessingJob", {
  name: "buddy-my-processing",
  roleArn: glueRole.arn,
  command: {
    name: "glueetl",
    scriptLocation: pulumi.interpolate`s3://${bucket.name}/glue/my-processing.py`,
    pythonVersion: "3",
  },
  defaultArguments: {
    "--job-language": "python",
    "--S3_BUCKET": bucket.name,
    "--GLUE_DATABASE": process.env.GLUE_DATABASE || "buddysystem",
    // Add your custom arguments
  },
  glueVersion: "4.0",
  numberOfWorkers: 2,
  workerType: "G.1X",
});
```

### Step 3: Add Trigger (if needed)

#### Event-Driven Trigger

Add to `infra/functions.ts`:

```typescript
export const myTriggerFunction = new sst.aws.Function("MyTriggerFunction", {
  link: [bucket],
  handler: "packages/functions/src/my-trigger.handler",
  permissions: [
    {
      actions: ["glue:StartJobRun"],
      resources: [myProcessingJob.arn],
    },
  ],
});

bucket.notify({
  notifications: [
    {
      name: "MyProcessingTrigger",
      function: myTriggerFunction.arn,
      filterPrefix: "processed/", // or your source path
      events: ["s3:ObjectCreated:*"],
    },
  ],
});
```

#### Scheduled Trigger

Add EventBridge rule:

```typescript
import * as aws from "@pulumi/aws";

new aws.cloudwatch.EventRule("MyScheduledRule", {
  scheduleExpression: "cron(0 2 * * ? *)", // Daily at 2 AM
});

new aws.cloudwatch.EventTarget("MyScheduledTarget", {
  rule: rule.name,
  arn: myProcessingJob.arn,
  roleArn: eventBridgeRole.arn,
});
```

### Step 4: Create Iceberg Table (if needed)

Create SQL file in `infra/`:

```sql
CREATE TABLE buddy.my_table (
  id varchar(50),
  metric_value double,
  created_at timestamp,
  year int,
  month int,
  day int
)
PARTITIONED BY (year, month, day)
LOCATION 's3://BUDDYBucket/curated/my_table/'
TBLPROPERTIES (
  'table_type' = 'ICEBERG',
  'format' = 'PARQUET'
);
```

## Best Practices

### 1. Error Handling
- Always wrap operations in try-catch
- Log errors with context
- Use job bookmarks for resumability

### 2. Performance
- Use partitioning for large datasets
- Optimize Spark operations (avoid shuffles)
- Use appropriate worker types and counts

### 3. Data Quality
- Validate schemas before writing
- Check for nulls and anomalies
- Log data quality metrics

### 4. Monitoring
- Add CloudWatch metrics
- Log processing statistics
- Track execution time

### 5. Cost Optimization
- Use appropriate worker types
- Enable job bookmarks to avoid reprocessing
- Clean up temporary files

## Example: Adding a Daily Aggregation Pipeline

1. **Create script**: `glue/processed-to-daily-stats.py`
2. **Add Glue job**: Update `infra/glue.ts`
3. **Add schedule**: EventBridge rule for daily execution
4. **Create table**: `infra/daily-stats-table.sql`
5. **Deploy**: `npx sst deploy`

## Testing

### Quick Test

```bash
# Install dependencies
pip install -r requirements-dev.txt

# Run local test script
python glue/test_local.py

# Run unit tests
pytest glue/test/ -v
```

### Detailed Testing Guide

See [Glue Development Guide](../docs/glue-development-guide.md) for:
- Local development setup
- Unit testing strategies
- Integration testing
- Debugging techniques
- Development workflow
```

### Testing Options

1. **Local PySpark Testing** (Fast iteration)
   ```bash
   python glue/test_local.py
   ```

2. **Unit Tests** (Test individual functions)
   ```bash
   pytest glue/test/test_raw_to_iceberg.py -v
   ```

3. **AWS Glue Studio** (Visual testing)
   - Open AWS Console → Glue Studio
   - Edit and test with sample data

4. **Sync and Test in AWS** (Full integration)
   ```bash
   # Sync script
   cd packages/scripts && npm run sync:glue
   
   # Run job
   aws glue start-job-run --job-name buddy-raw-to-iceberg
   ```

## Monitoring

Check job runs:
- AWS Glue Console
- CloudWatch Logs
- CloudWatch Metrics

## Troubleshooting

Common issues:
1. **Schema mismatch**: Ensure DataFrame schema matches Iceberg table
2. **Permissions**: Check IAM roles and policies
3. **Memory issues**: Increase worker count or type
4. **Timeout**: Increase job timeout

