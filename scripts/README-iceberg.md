# Creating Iceberg Tables with iceberg-aws

This project uses the `iceberg-aws` library (via `pyiceberg`) to create Iceberg tables in AWS Glue Data Catalog.

## Prerequisites

Install the required Python packages:

```bash
pip install pyiceberg[aws] s3fs
```

Or install from requirements file (recommended):

```bash
pip install -r scripts/requirements.txt
```

**Note:** `s3fs` is required for S3 access in pyiceberg. If you get "No module named 's3fs'" error, install it explicitly:
```bash
pip install s3fs
```

## Usage

After deploying infrastructure with `npx sst deploy`, create Iceberg tables:

```bash
# Create a single table
python3 scripts/create-iceberg-table.py questions-schema.json --bucket <your-bucket-name>

# Or use SST resources to get bucket name
sst shell
python3 scripts/create-iceberg-table.py questions-schema.json --bucket $(sst env BUDDYBucket.name)
```

## How It Works

1. **Infrastructure Deployment**: `npx sst deploy` creates the Glue database and placeholder table entries
2. **Iceberg Table Creation**: The Python script uses `pyiceberg` to:
   - Connect to AWS Glue Data Catalog
   - Create the Iceberg table with proper metadata location
   - Set up partitioning and table properties
   - Register the table in Glue

## Benefits of iceberg-aws

- ✅ **Proper Metadata**: Creates Iceberg tables with correct metadata location
- ✅ **Schema Management**: Handles schema evolution properly
- ✅ **Partitioning**: Supports Iceberg partitioning strategies
- ✅ **ACID Transactions**: Full ACID support for data operations
- ✅ **Time Travel**: Query historical versions of data

## Troubleshooting

**Table already exists?**
```bash
# Drop the table first (in Athena or via pyiceberg)
DROP TABLE buddysystem.questions;
# Then recreate
python3 scripts/create-iceberg-table.py questions-schema.json --bucket <bucket>
```

**Missing pyiceberg?**
```bash
pip install pyiceberg[aws]
```

**AWS credentials?**
Ensure your AWS credentials are configured:
```bash
aws configure
# Or use environment variables
export AWS_ACCESS_KEY_ID=...
export AWS_SECRET_ACCESS_KEY=...
```

