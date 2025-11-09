/**
 * Data Lakehouse Storage Bucket
 * 
 * This bucket implements a medallion architecture with multiple data zones:
 * 
 * 1. raw/ (Bronze Layer) - Source of truth, immutable raw data
 *    - Original format as received
 *    - Never modified or deleted
 *    - Accessible via presigned URLs
 * 
 * 2. processed/ (Silver Layer) - Cleaned and standardized data
 *    - Parquet format in Iceberg tables
 *    - Schema validated and enforced
 *    - ACID transactions via Iceberg
 *    - Partitioned by business logic
 * 
 * 3. curated/ (Gold Layer) - Business-ready analytics data
 *    - Aggregated and denormalized
 *    - Optimized for BI tools and ML
 *    - Pre-computed metrics
 *    - ML feature stores
 * 
 * 4. archive/ - Long-term retention
 *    - Historical data
 *    - Compliance and audit
 *    - Lifecycle policies for cost optimization
 * 
 * Security: IAM permissions enforce access control per zone
 * - Raw zone: Public write via presigned URLs, read for processing
 * - Processed/Curated/Archive: Write-only for processing jobs, read-only for analytics
 */
export const bucket = new sst.aws.Bucket("BUDDYBucket", {
  // No bucket policy deny needed for processed/curated/archive zones
  // Security is enforced via IAM permissions - only the Lambda function
  // has IAM permissions to write to these zones (granted via link and explicit permissions)
  // This is simpler and more reliable than trying to coordinate bucket policy with IAM roles
});