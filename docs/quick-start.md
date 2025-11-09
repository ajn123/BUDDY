# Data Lakehouse Quick Start Guide

## Overview

Your data lakehouse is now set up with a medallion architecture supporting multiple processing pipelines for analytics and AI workloads.

## Architecture Summary

```
Raw (Bronze) → Processed (Silver) → Curated (Gold)
     ↓              ↓                    ↓
  Source of    Cleaned &          Analytics &
   Truth       Standardized       ML Features
```

## Data Zones

1. **raw/** - Source of truth, immutable raw data
2. **processed/** - Cleaned data in Iceberg tables (Parquet)
3. **curated/** - Business-ready analytics and ML features
4. **archive/** - Long-term retention

## Processing Pipelines

### Pipeline 1: Raw → Processed ✅ (Active)
- **Trigger**: Automatic on file upload to `raw/`
- **Job**: `buddy-raw-to-iceberg`
- **Output**: `buddy.questions` Iceberg table
- **Status**: Currently active and triggered by Lambda

### Pipeline 2: Processed → Curated Analytics (Ready)
- **Trigger**: Manual or scheduled (to be configured)
- **Job**: `buddy-processed-to-curated`
- **Output**: `buddy.daily_question_stats` Iceberg table
- **Purpose**: Daily aggregations for BI dashboards

### Pipeline 3: Processed → ML Features (Ready)
- **Trigger**: Manual or scheduled (to be configured)
- **Job**: `buddy-processed-to-ml-features`
- **Output**: `buddy.question_ml_features` Iceberg table
- **Purpose**: ML features and embeddings for AI workloads

## Setup Steps

### 1. Create Iceberg Tables

Run these SQL scripts in AWS Athena:

```bash
# Processed layer table (if not already created)
cat infra/iceberg-table.sql

# Curated analytics table
cat infra/curated-daily-stats-table.sql

# ML features table
cat infra/curated-ml-features-table.sql
```

### 2. Deploy Infrastructure

```bash
npx sst deploy
```

This will:
- Upload Glue scripts to S3
- Create Glue jobs for all pipelines
- Set up IAM roles and permissions
- Configure S3 bucket notifications

### 3. Test Raw → Processed Pipeline

Upload a file to trigger the pipeline:

```bash
# Via API (if you have upload endpoint)
curl -X POST https://your-api/upload \
  -F "file=@test-question.txt"

# Or directly to S3
aws s3 cp test-question.txt s3://BUDDYBucket/raw/test-question.txt
```

The Lambda will automatically trigger the Glue job.

### 4. Run Curated Pipelines

#### Option A: Manual Trigger

```bash
aws glue start-job-run \
  --job-name buddy-processed-to-curated \
  --arguments '{
    "--S3_BUCKET": "BUDDYBucket",
    "--GLUE_DATABASE": "buddysystem",
    "--SOURCE_TABLE": "questions",
    "--TARGET_TABLE": "daily_question_stats"
  }'
```

#### Option B: Schedule with EventBridge

Add to `infra/glue.ts`:

```typescript
// Schedule curated analytics job to run daily at 2 AM
const curatedSchedule = new aws.cloudwatch.EventRule("CuratedAnalyticsSchedule", {
  scheduleExpression: "cron(0 2 * * ? *)",
});

new aws.cloudwatch.EventTarget("CuratedAnalyticsTarget", {
  rule: curatedSchedule.name,
  arn: curatedAnalyticsJob.arn,
  roleArn: eventBridgeRole.arn,
});
```

## Querying Data

### Processed Layer (Silver)

```sql
-- Query processed questions
SELECT * FROM buddy.questions 
WHERE year = 2025 AND month = 1 
LIMIT 10;

-- Time travel query
SELECT * FROM buddy.questions 
FOR SYSTEM_TIME AS OF TIMESTAMP '2025-01-15 00:00:00';
```

### Curated Analytics (Gold)

```sql
-- Daily statistics
SELECT * FROM buddy.daily_question_stats 
WHERE year = 2025 AND month = 1 
ORDER BY date DESC;

-- Aggregated metrics
SELECT 
  status,
  SUM(question_count) as total_questions,
  AVG(unique_questions) as avg_unique
FROM buddy.daily_question_stats
GROUP BY status;
```

### ML Features (Gold)

```sql
-- Get questions with embeddings
SELECT 
  question_id,
  question,
  question_length,
  word_count,
  embedding
FROM buddy.question_ml_features
WHERE year = 2025 AND month = 1
LIMIT 10;
```

## Monitoring

### Glue Job Runs

```bash
# List recent job runs
aws glue get-job-runs --job-name buddy-raw-to-iceberg

# Check job status
aws glue get-job-run \
  --job-name buddy-raw-to-iceberg \
  --run-id <run-id>
```

### CloudWatch Logs

- Glue job logs: `/aws-glue/jobs/output`
- Lambda logs: `/aws/lambda/ConversionFunction`

### CloudWatch Metrics

- Glue job duration
- Records processed
- Data volume
- Error rates

## Adding New Pipelines

See `glue/README.md` for detailed instructions on adding new processing pipelines.

## Next Steps

1. **Set up scheduling**: Configure EventBridge rules for curated pipelines
2. **Create BI dashboards**: Connect QuickSight or Tableau to curated tables
3. **ML workflows**: Use ML features table for model training
4. **Data quality**: Add data quality monitoring jobs
5. **Cost optimization**: Set up S3 lifecycle policies for archive zone

## Troubleshooting

### Glue Job Fails

1. Check CloudWatch logs for errors
2. Verify Iceberg table exists
3. Check IAM permissions
4. Verify S3 paths are correct

### Schema Mismatch

1. Check table schema in Glue Data Catalog
2. Ensure DataFrame schema matches table schema
3. Use schema evolution if needed

### Performance Issues

1. Increase worker count in Glue job config
2. Optimize partitioning strategy
3. Use appropriate worker types (G.1X, G.2X, etc.)

## Resources

- [Architecture Documentation](./data-lakehouse-architecture.md)
- [Pipeline Guide](../glue/README.md)
- [AWS Glue Documentation](https://docs.aws.amazon.com/glue/)
- [Apache Iceberg Documentation](https://iceberg.apache.org/)

