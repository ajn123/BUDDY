# Glue ETL Quick Start

## Setup (One-time)

```bash
# Install Python dependencies
pip install -r glue/requirements-dev.txt

# Verify setup
python glue/test_local.py
```

## Development Workflow

### 1. Edit Script
```bash
code glue/raw-to-iceberg.py
```

### 2. Test Locally
```bash
# Quick test
python glue/test_local.py

# Unit tests
pytest glue/test/ -v
```

### 3. Sync to AWS
```bash
cd packages/scripts
npm run sync:glue
```

### 4. Test in AWS
```bash
# Run job
aws glue start-job-run --job-name buddy-raw-to-iceberg

# Check status
aws glue get-job-run --job-name buddy-raw-to-iceberg --run-id <id>

# View logs
aws logs tail /aws-glue/jobs/output --follow
```

## Common Commands

```bash
# Test locally
python glue/test_local.py

# Run all tests
pytest glue/test/ -v

# Sync script to S3
cd packages/scripts && npm run sync:glue

# List Glue jobs
aws glue list-jobs

# Get job details
aws glue get-job --job-name buddy-raw-to-iceberg

# Start job run
aws glue start-job-run --job-name buddy-raw-to-iceberg

# Get job run status
aws glue get-job-run --job-name buddy-raw-to-iceberg --run-id <id>

# View CloudWatch logs
aws logs tail /aws-glue/jobs/output --follow
```

## Testing Checklist

Before deploying:
- [ ] Local test passes (`python glue/test_local.py`)
- [ ] Unit tests pass (`pytest glue/test/ -v`)
- [ ] Schema validation works
- [ ] Error handling tested
- [ ] Tested with sample data
- [ ] Code reviewed

## Troubleshooting

**Local test fails:**
- Check Python version (3.9+)
- Install dependencies: `pip install -r glue/requirements-dev.txt`
- Check Spark installation

**Glue job fails:**
- Check CloudWatch logs
- Verify IAM permissions
- Check S3 paths
- Validate schema matches table

**Schema mismatch:**
- Check table schema in Glue Data Catalog
- Ensure DataFrame schema matches
- Use schema evolution if needed

## Resources

- [Full Development Guide](../docs/glue-development-guide.md)
- [Pipeline Guide](./README.md)
- [AWS Glue Docs](https://docs.aws.amazon.com/glue/)

