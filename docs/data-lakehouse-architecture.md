# Data Lakehouse Architecture

## Overview

This document describes the BUDDY data lakehouse architecture, designed to support multiple analytics and AI workloads while maintaining raw data as the source of truth.

## Architecture Principles

1. **Raw Data as Source of Truth**: All raw data is preserved immutably in the `raw/` zone
2. **Multi-Layer Processing**: Data flows through multiple layers for different use cases
3. **Schema Evolution**: Support for schema changes over time
4. **ACID Transactions**: Using Iceberg for reliable data management
5. **Separation of Concerns**: Each layer serves a specific purpose

## Data Zones (Medallion Architecture)

### 1. Raw Zone (Bronze Layer) - Source of Truth

**Location**: `s3://bucket/raw/`

**Purpose**: 
- Immutable source of truth
- Preserves original data exactly as received
- Never modified or deleted (except for compliance/retention policies)

**Characteristics**:
- Original format (text, JSON, CSV, etc.)
- No transformations applied
- Partitioned by date/time if applicable
- Retained indefinitely (or per retention policy)

**Access Pattern**:
- Write: Upload via presigned URLs or direct S3 upload
- Read: Processing jobs, data recovery, audit

**Example Structure**:
```
raw/
├── 2025/
│   ├── 01/
│   │   ├── 15/
│   │   │   ├── question_001.txt
│   │   │   ├── question_002.txt
│   │   │   └── survey_data_20250115.json
│   │   └── 16/
│   │       └── ...
│   └── 02/
│       └── ...
└── archive/
    └── [moved files after retention period]
```

---

### 2. Processed Zone (Silver Layer) - Cleaned & Standardized

**Location**: `s3://bucket/processed/`

**Purpose**:
- Cleaned and validated data
- Standardized schema
- Ready for further processing
- ACID transactions via Iceberg

**Characteristics**:
- Parquet format (columnar, efficient)
- Schema validation and enforcement
- Data quality checks applied
- Partitioned by business logic (date, category, etc.)
- Supports schema evolution

**Processing**:
- Raw → Processed: Glue ETL jobs
- Automatic triggers on raw data upload
- Schema inference and validation
- Deduplication and data quality checks

**Example Structure**:
```
processed/
├── survey_questions/          # Iceberg table
│   ├── data/
│   │   ├── year=2025/
│   │   │   ├── month=01/
│   │   │   │   └── day=15/
│   │   │   │       └── [parquet files]
│   │   │   └── ...
│   │   └── metadata/
│   └── [Iceberg metadata files]
└── [other processed datasets]
```

**Iceberg Tables**:
- `buddy.survey_questions` - Main survey data table
- Supports time travel queries
- Schema evolution without breaking changes
- Optimized for analytical queries

---

### 3. Curated Zone (Gold Layer) - Business-Ready Analytics

**Location**: `s3://bucket/curated/`

**Purpose**:
- Business-ready, aggregated data
- Optimized for analytics and reporting
- Pre-computed metrics and aggregations
- Ready for BI tools and dashboards

**Characteristics**:
- Parquet format
- Denormalized and aggregated
- Business logic applied
- Optimized for query performance
- May include ML features

**Use Cases**:
- Business intelligence dashboards
- Reporting and analytics
- ML feature stores
- Data science workflows

**Example Structure**:
```
curated/
├── analytics/
│   ├── daily_question_stats/   # Daily aggregations
│   ├── user_engagement/        # User-level metrics
│   └── trends/                 # Time-series aggregations
├── ml_features/
│   ├── question_embeddings/    # Vector embeddings for AI
│   ├── text_features/          # NLP features
│   └── training_datasets/      # Prepared ML datasets
└── reports/
    └── [pre-computed reports]
```

**Processing**:
- Processed → Curated: Scheduled Glue jobs or Lambda functions
- Aggregations and transformations
- Feature engineering for ML
- Data enrichment

---

### 4. Archive Zone - Long-Term Storage

**Location**: `s3://bucket/archive/`

**Purpose**:
- Long-term retention
- Compliance and audit requirements
- Historical data access
- Cost optimization (may use Glacier)

**Characteristics**:
- Compressed formats
- Infrequent access
- Lifecycle policies for cost optimization
- Retention policies enforced

**Example Structure**:
```
archive/
├── 2024/
│   └── [archived data]
├── 2023/
│   └── [archived data]
└── [older data]
```

---

## Processing Pipelines

### Pipeline 1: Raw → Processed (ETL)

**Trigger**: S3 event on `raw/` folder upload
**Component**: Lambda → Glue Job
**Output**: Iceberg table in `processed/`

**Steps**:
1. File uploaded to `raw/`
2. Lambda triggers Glue job
3. Glue job reads raw files
4. Applies schema validation
5. Writes to Iceberg table
6. Updates metadata

**Current Implementation**: ✅ `raw-to-iceberg.py`

---

### Pipeline 2: Processed → Curated (Analytics)

**Trigger**: Scheduled (daily/hourly) or event-driven
**Component**: Glue Job or Lambda
**Output**: Aggregated tables in `curated/`

**Use Cases**:
- Daily question statistics
- User engagement metrics
- Trend analysis
- Pre-computed aggregations

**Example Jobs**:
- `processed-to-analytics.py` - Daily aggregations
- `processed-to-ml-features.py` - ML feature engineering

---

### Pipeline 3: Processed → ML Features (AI)

**Trigger**: Scheduled or on-demand
**Component**: Glue Job with ML libraries
**Output**: Feature store in `curated/ml_features/`

**Use Cases**:
- Text embeddings for semantic search
- NLP feature extraction
- Training dataset preparation
- Model inference data

**Example Jobs**:
- `generate-embeddings.py` - Vector embeddings
- `extract-features.py` - Feature engineering

---

### Pipeline 4: Data Quality & Monitoring

**Trigger**: After each processing step
**Component**: Lambda or Glue Job
**Output**: Quality metrics and alerts

**Checks**:
- Data completeness
- Schema validation
- Anomaly detection
- Record counts
- Data freshness

---

## Data Flow Diagram

```
┌─────────────┐
│   Upload    │
│  (API/Web)  │
└──────┬──────┘
       │
       ▼
┌─────────────────────────────────┐
│      RAW ZONE (Bronze)          │
│  s3://bucket/raw/               │
│  • Immutable                    │
│  • Source of truth              │
│  • Original format              │
└──────┬──────────────────────────┘
       │
       │ [Pipeline 1: ETL]
       │ Lambda → Glue Job
       ▼
┌─────────────────────────────────┐
│   PROCESSED ZONE (Silver)       │
│  s3://bucket/processed/         │
│  • Iceberg tables               │
│  • Parquet format               │
│  • Cleaned & validated          │
│  • ACID transactions            │
└──────┬──────────────────────────┘
       │
       ├─────────────────┬─────────────────┐
       │                 │                 │
       │ [Pipeline 2]    │ [Pipeline 3]    │ [Pipeline 4]
       │ Analytics       │ ML Features     │ Quality
       ▼                 ▼                 ▼
┌──────────────┐  ┌──────────────┐  ┌──────────────┐
│  CURATED     │  │  CURATED     │  │  MONITORING  │
│  Analytics   │  │  ML Features │  │  Metrics     │
└──────────────┘  └──────────────┘  └──────────────┘
       │                 │
       └─────────┬───────┘
                 │
                 ▼
         ┌───────────────┐
         │   BI Tools    │
         │   ML Models   │
         │   Analytics   │
         └───────────────┘
```

---

## Technology Stack

### Storage
- **S3**: Object storage for all zones
- **Iceberg**: Table format for processed zone
- **Parquet**: Columnar format for analytics

### Processing
- **AWS Glue**: ETL jobs for large-scale processing
- **AWS Lambda**: Event-driven processing and triggers
- **PySpark**: Data processing engine

### Query & Analytics
- **AWS Athena**: SQL queries on S3 data
- **Iceberg**: ACID transactions and time travel

### AI/ML
- **SageMaker**: ML model training and inference
- **Feature Store**: ML features in curated zone
- **Embeddings**: Vector data for semantic search

---

## Best Practices

### 1. Data Governance
- **Schema Registry**: Centralized schema management
- **Data Catalog**: Glue Data Catalog for discovery
- **Lineage**: Track data flow between layers
- **Access Control**: IAM policies per zone

### 2. Cost Optimization
- **Lifecycle Policies**: Move old data to Glacier
- **Partitioning**: Efficient querying and storage
- **Compression**: Parquet compression
- **Cleanup**: Remove temporary files

### 3. Data Quality
- **Validation**: Schema validation at each layer
- **Monitoring**: Data quality metrics
- **Alerting**: Notifications on failures
- **Testing**: Data quality tests

### 4. Scalability
- **Partitioning**: Date-based partitioning
- **Parallel Processing**: Glue job parallelism
- **Auto-scaling**: Glue auto-scaling
- **Caching**: Query result caching

---

## Access Patterns

### Reading Data

1. **Raw Zone**: 
   - Direct S3 access
   - Audit and recovery
   - Reprocessing

2. **Processed Zone**:
   - Athena SQL queries
   - Iceberg time travel
   - Schema-aware access

3. **Curated Zone**:
   - BI tools (Tableau, QuickSight)
   - ML training pipelines
   - Analytics dashboards

### Writing Data

1. **Raw Zone**: 
   - Presigned URLs
   - Direct S3 uploads
   - API endpoints

2. **Processed Zone**:
   - Glue ETL jobs only
   - Iceberg append operations
   - Schema evolution

3. **Curated Zone**:
   - Scheduled Glue jobs
   - ML feature pipelines
   - Aggregation jobs

---

## Security

### IAM Policies
- **Raw Zone**: Public read/write via presigned URLs
- **Processed Zone**: Read-only for analytics, write-only for Glue
- **Curated Zone**: Read-only for BI/ML, write-only for processing jobs

### Encryption
- **At Rest**: S3 server-side encryption (SSE-S3 or SSE-KMS)
- **In Transit**: TLS/SSL for all transfers

### Access Control
- **Principle of Least Privilege**: Minimal required permissions
- **Role-Based Access**: Different roles per use case
- **Audit Logging**: CloudTrail for all access

---

## Monitoring & Observability

### Metrics
- **Data Volume**: Bytes per zone
- **Processing Time**: Job execution duration
- **Data Quality**: Validation pass rates
- **Cost**: Storage and compute costs

### Logging
- **CloudWatch Logs**: Glue job logs
- **CloudTrail**: API access logs
- **S3 Access Logs**: Object access tracking

### Alerting
- **Processing Failures**: Glue job failures
- **Data Quality Issues**: Validation failures
- **Cost Thresholds**: Budget alerts

---

## Future Enhancements

1. **Streaming Processing**: Kinesis for real-time data
2. **Data Catalog**: Enhanced metadata management
3. **Data Lineage**: Visual data flow tracking
4. **ML Ops**: Automated ML pipeline orchestration
5. **Data Sharing**: Cross-account data sharing
6. **Governance**: Data classification and tagging

---

## References

- [AWS Data Lake Architecture](https://aws.amazon.com/solutions/implementations/data-lake-solution/)
- [Apache Iceberg Documentation](https://iceberg.apache.org/)
- [Medallion Architecture](https://www.databricks.com/glossary/medallion-architecture)
- [Data Lakehouse Best Practices](https://aws.amazon.com/blogs/big-data/building-a-data-lakehouse-on-aws/)

