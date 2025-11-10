import { bucket } from "./storage";
import { authFunction } from "./functions";
import { userPool, userPoolClient } from "./auth";
import { athenaDatabase } from "./athena";
// import { jsonToTableJob } from "./glue"; // Commented out - universal ETL job disabled

export const web = new sst.aws.Nextjs("BUDDYWeb", {
  path: "packages/web",
  link: [bucket, authFunction, userPool, userPoolClient], // jsonToTableJob removed - universal ETL job disabled
  domain: "find-a-buddy.com",
  permissions: [
    // Glue job permissions commented out - universal ETL job disabled
    // {
    //   actions: ["glue:StartJobRun"],
    //   resources: [jsonToTableJob.arn],
    // },
    {
      actions: ["s3:PutObject", "s3:GetObject"],
      resources: [bucket.arn.apply(arn => `${arn}/*`)],
    },
    // Athena permissions for executing queries
    {
      actions: [
        "athena:StartQueryExecution",
        "athena:GetQueryExecution",
        "athena:GetQueryResults",
        "athena:StopQueryExecution",
      ],
      resources: ["*"], // Athena doesn't support resource-level permissions
    },
    // Glue permissions for accessing database and tables
    // Athena needs Glue permissions to read and update table metadata
    // Iceberg tables update Glue metadata when data is inserted
    // Using wildcard because Athena needs access to all Glue catalog resources
    {
      actions: [
        "glue:GetDatabase",
        "glue:GetDatabases",
        "glue:GetTable",
        "glue:GetTables",
        "glue:UpdateTable", // Required for Iceberg table metadata updates
        "glue:GetPartitions",
        "glue:GetPartition",
        "glue:BatchGetPartition",
        "glue:GetTableVersion",
        "glue:GetTableVersions",
      ],
      resources: ["*"], // Glue catalog access requires wildcard for Athena
    },
    // S3 permissions for Athena query results
    {
      actions: ["s3:GetObject", "s3:PutObject"],
      resources: [bucket.arn.apply(arn => `${arn}/athena-results/*`)],
    },
    // S3 permissions for Iceberg table data location (needed for INSERT operations)
    {
      actions: [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:ListBucket",
      ],
      resources: [
        bucket.arn.apply(arn => `${arn}/processed/*`), // All processed tables
        bucket.arn, // Bucket itself for ListBucket
      ],
    },
  ],
});