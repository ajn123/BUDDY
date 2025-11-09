# Glue Job Development Guide

Develop Glue ETL jobs locally and sync them to AWS.

## Workflow

### 1. Edit Glue Script Locally

```bash
# Edit your Glue script
code glue/raw-to-iceberg.py
```

### 2. Test Locally (Optional)

```bash
# Use the local test script
python glue/test_local.py
```

### 3. Sync to AWS

```bash
# From packages/scripts directory
cd packages/scripts
npm run sync:glue

# Or from project root with SST shell
sst shell
npm run sync:glue
```

This will:
1. Upload your local script to S3 (`s3://bucket/glue/raw-to-iceberg.py`)
2. Update the Glue job to point to the new script
3. Ready to run!

### 4. Test in AWS

```bash
# Upload a test file to trigger the Lambda
aws s3 cp test.txt s3://BUDDYBucket/raw/test.txt

# Or manually trigger the Glue job
aws glue start-job-run --job-name buddy-raw-to-iceberg
```

## Sync Script Options

The sync script (`scripts/sync-glue.ts`) supports:

```bash
# Use environment variables
S3_BUCKET=your-bucket-name npm run sync:glue

# Specify different script
GLUE_SCRIPT_PATH=glue/my-custom-script.py npm run sync:glue

# Specify different job
GLUE_JOB_NAME=my-glue-job npm run sync:glue
```

## Environment Variables

- `S3_BUCKET` or `BUDDY_BUCKET`: S3 bucket name (auto-detected from SST if available)
- `GLUE_JOB_NAME`: Glue job name (default: `buddy-raw-to-iceberg`)
- `GLUE_SCRIPT_PATH`: Path to local script (default: `glue/raw-to-iceberg.py`)

## Quick Reference

```bash
# Edit script
code glue/raw-to-iceberg.py

# Sync to AWS
cd packages/scripts && npm run sync:glue

# Test
aws s3 cp test.txt s3://BUDDYBucket/raw/test.txt

# Check logs
aws logs tail /aws-glue/jobs/output --follow
```

## Tips

1. **Fast Iteration**: Edit → Sync → Test (no need to redeploy infrastructure)
2. **Version Control**: Your scripts are in git, S3 is just for execution
3. **Multiple Scripts**: Create new scripts in `glue/` and sync them individually
4. **Local Testing**: Use `glue/test_local.py` to test logic before syncing

## Troubleshooting

**Script not found?**
- Check `GLUE_SCRIPT_PATH` environment variable
- Default path is `glue/raw-to-iceberg.py` relative to project root

**Bucket not found?**
- Run from SST shell: `sst shell`
- Or set `S3_BUCKET` environment variable

**Job not found?**
- The script will warn but continue
- Deploy infrastructure first: `npx sst deploy`

