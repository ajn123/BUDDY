# Glue Job Sync Script

This script syncs your local Glue job script to S3 and updates the Glue job configuration.

## Usage

```bash
# From the packages/scripts directory
cd packages/scripts
npm run sync:glue

# Or with explicit bucket name
S3_BUCKET=your-bucket-name npm run sync:glue

# Or from SST shell (automatically gets bucket from resources)
sst shell
npm run sync:glue
```

## Environment Variables

- `S3_BUCKET` or `BUDDY_BUCKET`: Your S3 bucket name (optional if running from SST shell)
- `GLUE_JOB_NAME`: Glue job name (default: `universal-etl`)
- `GLUE_SCRIPT_PATH`: Path to the local script file (default: `../../glue/universal-etl.py`)

## What it does

1. Automatically detects your S3 bucket name from SST resources (if available)
2. Reads the local Glue script from the specified path (default: `glue/universal-etl.py`)
3. Uploads it to `s3://<bucket>/glue/<script-filename>`
4. Updates the Glue job configuration to point to the uploaded script

## Prerequisites

- AWS credentials configured (via AWS CLI, environment variables, or IAM role)
- S3 bucket exists
- Glue job exists (or the script will warn and skip job update)

## Workflow

1. Edit your Glue script locally (e.g., `glue/universal-etl.py`)
2. Run `npm run sync:glue` to upload and update the job
3. Test by uploading a file to `raw/` or running the job manually

