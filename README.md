# BUDDY Data Lakehouse

A data lakehouse implementation with AWS Glue ETL jobs for processing raw data into structured formats.

## Architecture

- **Raw Zone** (Bronze): Source of truth, immutable raw data
- **Processed Zone** (Silver): Cleaned data in Iceberg tables (Parquet)
- **Curated Zone** (Gold): Business-ready analytics and ML features

## Quick Start

### 1. Deploy Infrastructure

```bash
npx sst deploy
```

### 2. Develop Glue Jobs Locally

```bash
# Edit your Glue script
code glue/raw-to-iceberg.py

# Test locally (optional)
python glue/test_local.py

# Sync to AWS
cd packages/scripts
npm run sync:glue
```

### 3. Test

```bash
# Upload file (triggers Lambda → Glue job)
aws s3 cp test.txt s3://BUDDYBucket/raw/test.txt

# Check logs
aws logs tail /aws-glue/jobs/output --follow
```

## Development Workflow

1. **Edit** → `code glue/raw-to-iceberg.py`
2. **Sync** → `cd packages/scripts && npm run sync:glue`
3. **Test** → Upload file to `s3://bucket/raw/`
4. **Monitor** → Check CloudWatch logs

## Key Components

- **Glue Jobs**: ETL processing (`glue/`)
- **Lambda Trigger**: Auto-triggers Glue on S3 upload (`packages/functions/src/conversion.ts`)
- **Sync Script**: Uploads local scripts to S3 (`scripts/sync-glue.ts`)

## Documentation

- [Glue Development Guide](glue/DEVELOPMENT.md) - How to develop and sync Glue jobs
- [Data Lakehouse Architecture](docs/data-lakehouse-architecture.md) - Full architecture docs
- [Glue Testing Guide](glue/QUICK_START.md) - Local testing setup

## Project Structure

```
├── glue/              # Glue ETL scripts
├── infra/             # Infrastructure (SST)
│   ├── glue.ts       # Glue job definitions
│   ├── functions.ts  # Lambda trigger
│   └── storage.ts    # S3 bucket
├── packages/
│   └── functions/    # Lambda handlers
└── scripts/          # Utility scripts
    └── sync-glue.ts  # Sync local scripts to S3
```



# Database
We are using athena, schemas are defined in /schemas
if you want to sync the local schema changes with Glue Catalog run
```
    npx sst shell
    npm run sync-schemas
```