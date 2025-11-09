import { bucket } from "./storage";

// Note: aws is available globally in SST, no need to import

/**
 * Glue Data Crawlers for automatic schema detection
 * 
 * Crawlers automatically detect schema changes in raw JSON data and update Glue tables.
 * This works alongside Iceberg tables created via Athena DDL.
 * 
 * Architecture:
 * - Raw data: s3://bucket/raw/{table}/ → Crawled by Glue Crawler → {table}_raw tables
 * - Processed data: s3://bucket/processed/{table}/ → Iceberg tables (created via Athena DDL)
 * - ETL: Move data from raw tables to Iceberg tables
 * 
 * Usage:
 *   import { athenaDatabase } from "./athena";
 *   import { createTableCrawler } from "./crawlers";
 *   const questionsCrawler = createTableCrawler("questions", athenaDatabase);
 */

// IAM role for Glue Crawler
const crawlerRole = new aws.iam.Role("GlueCrawlerRole", {
  assumeRolePolicy: JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Action: "sts:AssumeRole",
        Effect: "Allow",
        Principal: {
          Service: "glue.amazonaws.com",
        },
      },
    ],
  }),
});

// Attach AWS managed policy for Glue
new aws.iam.RolePolicyAttachment("GlueCrawlerServiceRole", {
  role: crawlerRole.name,
  policyArn: "arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole",
});

// Custom policy for S3 and Glue access
const crawlerPolicy = bucket.arn.apply(arn => JSON.stringify({
  Version: "2012-10-17",
  Statement: [
    {
      Effect: "Allow",
      Action: [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject",
        "s3:ListBucket"
      ],
      Resource: [
        `${arn}/*`,
        arn
      ]
    },
    {
      Effect: "Allow",
      Action: [
        "glue:GetDatabase",
        "glue:GetTable",
        "glue:CreateTable",
        "glue:UpdateTable",
        "glue:DeleteTable"
      ],
      Resource: ["*"]
    }
  ]
}));

new aws.iam.RolePolicy("GlueCrawlerAccess", {
  role: crawlerRole.name,
  policy: crawlerPolicy,
});

/**
 * Create a crawler for a specific table's raw data
 * 
 * The crawler will:
 * 1. Scan s3://bucket/raw/{tableName}/
 * 2. Automatically detect schema from JSON files
 * 3. Create/update a table in Glue: {tableName}_raw
 * 4. Detect schema changes automatically on each run
 * 
 * Example:
 *   import { athenaDatabase } from "./athena";
 *   const questionsCrawler = createTableCrawler("questions", athenaDatabase);
 *   
 *   // Schedule the crawler to run automatically
 *   const schedule = new aws.glue.Trigger("QuestionsCrawlerSchedule", {
 *     name: "questions-crawler-schedule",
 *     type: "SCHEDULED",
 *     schedule: "cron(0 0 * * ? *)", // Daily at midnight
 *     actions: [{
 *       crawlerName: questionsCrawler.name,
 *     }],
 *   });
 */
export function createTableCrawler(
  tableName: string,
  database: aws.glue.CatalogDatabase,
  description?: string
) {
  const crawlerName = `${tableName}-raw-crawler`;
  const rawTableName = `${tableName}_raw`;
  
  return new aws.glue.Crawler(crawlerName, {
    name: crawlerName,
    role: crawlerRole.arn,
    databaseName: database.name,
    description: description || `Crawler for ${tableName} raw data - automatically detects schema changes`,
    
    // Crawl the raw data location
    s3Targets: [{
      path: bucket.name.apply(name => `s3://${name}/raw/${tableName}/`),
    }],
    
    // Schema update behavior
    schemaChangePolicy: {
      updateBehavior: "UPDATE_IN_DATABASE", // Update table schema when changes detected
      deleteBehavior: "LOG", // Log deletions, don't delete from table
    },
    
    // Table name (crawler will create/update this table)
    // Note: Using tablePrefix to create {tableName}_raw table
    tablePrefix: rawTableName,
    
    // Configuration for JSON files
    configuration: JSON.stringify({
      "Version": 1.0,
      "CrawlerOutput": {
        "Partitions": {
          "AddOrUpdateBehavior": "InheritFromTable"
        }
      },
      "Grouping": {
        "TableGroupingPolicy": "CombineCompatibleSchemas"
      }
    }),
    
    // Classifiers for JSON
    classifiers: [
      "json"
    ],
  }, {
    dependsOn: [database, bucket, crawlerRole],
  });
}

// Export the crawler role for use in scheduling
export { crawlerRole };
