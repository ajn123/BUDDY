import { GlueClient, CreateDatabaseCommand, GetDatabaseCommand } from "@aws-sdk/client-glue";
import { S3Client, ListBucketsCommand } from "@aws-sdk/client-s3";

const glueClient = new GlueClient({ region: "us-east-1" });
const s3Client = new S3Client({ region: "us-east-1" });

/**
 * Create the Glue database if it doesn't exist
 * 
 * Usage:
 *   npx tsx scripts/create-database.ts
 *   BUDDY_BUCKET=your-bucket-name npx tsx scripts/create-database.ts
 */

async function getBucketName(): Promise<string> {
  // Try environment variable first
  const envBucket = process.env.BUDDY_BUCKET || process.env.S3_BUCKET;
  if (envBucket) {
    return envBucket;
  }
  
  // Try SST Resource (if available)
  try {
    const { Resource } = await import("sst");
    return Resource.BUDDYBucket.name;
  } catch {
    // SST not available, continue to AWS lookup
  }
  
  // Try to find bucket by listing buckets with "buddy" in the name
  try {
    const response = await s3Client.send(new ListBucketsCommand({}));
    const buddyBucket = response.Buckets?.find(b => 
      b.Name?.toLowerCase().includes("buddy")
    );
    if (buddyBucket?.Name) {
      return buddyBucket.Name;
    }
  } catch (error) {
    console.warn("Could not list S3 buckets:", error);
  }
  
  throw new Error(
    "Could not determine S3 bucket name. Please set BUDDY_BUCKET environment variable.\n" +
    "  Example: BUDDY_BUCKET=your-bucket-name npx tsx scripts/create-database.ts"
  );
}

async function createDatabase() {
  const bucketName = await getBucketName();
  const databaseName = "buddysystem";
  
  console.log(`Checking if database ${databaseName} exists...`);
  
  // Check if database exists
  try {
    await glueClient.send(
      new GetDatabaseCommand({ Name: databaseName })
    );
    console.log(`✓ Database ${databaseName} already exists`);
    return;
  } catch (error: any) {
    if (error.name === "EntityNotFoundException") {
      console.log(`Database ${databaseName} does not exist. Creating it...`);
    } else {
      throw error;
    }
  }
  
  // Create the database
  try {
    await glueClient.send(
      new CreateDatabaseCommand({
        DatabaseInput: {
          Name: databaseName,
          Description: "Database for Athena queries and Glue ETL jobs - tables defined here",
          LocationUri: `s3://${bucketName}/`,
          Parameters: {
            comment: "BUDDY system database for Athena and Glue",
          },
        },
      })
    );
    console.log(`✓ Successfully created database ${databaseName}`);
  } catch (error: any) {
    if (error.name === "AlreadyExistsException") {
      console.log(`✓ Database ${databaseName} already exists (created concurrently)`);
    } else {
      console.error(`✗ Failed to create database: ${error.message}`);
      throw error;
    }
  }
}

createDatabase().catch((err) => {
  console.error(err);
  process.exit(1);
});

