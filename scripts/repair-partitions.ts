import { Resource } from "sst";
import { GlueClient, GetTableCommand, GetPartitionsCommand, BatchCreatePartitionCommand } from "@aws-sdk/client-glue";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";

const glueClient = new GlueClient({ region: "us-east-1" });
const s3Client = new S3Client({ region: "us-east-1" });
const athenaClient = new AthenaClient({ region: "us-east-1" });

async function repairPartitions() {
  const databaseName = "buddysystem";
  const tableName = "users";
  const bucketName = Resource.BUDDYBucket.name;
  const outputPath = `s3://${bucketName}/processed/${tableName}/`;

  console.log(`Repairing partitions for: ${databaseName}.${tableName}`);
  console.log(`Data location: ${outputPath}\n`);

  try {
    // Get table info
    const tableResponse = await glueClient.send(
      new GetTableCommand({
        DatabaseName: databaseName,
        Name: tableName,
      })
    );

    console.log("✓ Table found");
    console.log(`Location: ${tableResponse.Table?.StorageDescriptor?.Location}`);
    console.log(`Partition Keys:`, tableResponse.Table?.PartitionKeys?.map(p => p.Name).join(", "));

    // Check existing partitions
    try {
      const partitionsResponse = await glueClient.send(
        new GetPartitionsCommand({
          DatabaseName: databaseName,
          TableName: tableName,
        })
      );

      console.log(`\nExisting partitions: ${partitionsResponse.Partitions?.length || 0}`);
      if (partitionsResponse.Partitions && partitionsResponse.Partitions.length > 0) {
        console.log("Sample partitions:");
        partitionsResponse.Partitions.slice(0, 5).forEach((p, i) => {
          console.log(`  ${i + 1}. ${p.Values?.join("/")}`);
        });
      }
    } catch (e: any) {
      console.log(`\n⚠ Could not get existing partitions: ${e.message}`);
    }

    // Check S3 for partition directories
    console.log(`\nChecking S3 for partition directories...`);
    const prefix = `processed/${tableName}/`;
    const listResponse = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        Delimiter: "/",
      })
    );

    if (listResponse.CommonPrefixes && listResponse.CommonPrefixes.length > 0) {
      console.log(`✓ Found ${listResponse.CommonPrefixes.length} partition directories in S3:`);
      listResponse.CommonPrefixes.slice(0, 10).forEach((p, i) => {
        console.log(`  ${i + 1}. ${p.Prefix}`);
      });
    } else {
      console.log("⚠ No partition directories found in S3");
      console.log("  This might mean:");
      console.log("  - Data was written without partitions");
      console.log("  - Data is in a different location");
      console.log("  - No data has been written yet");
    }

    // Try to repair partitions using Athena
    console.log(`\nAttempting to repair partitions using MSCK REPAIR TABLE...`);
    const query = `MSCK REPAIR TABLE ${databaseName}.${tableName}`;
    
    try {
      const queryResponse = await athenaClient.send(
        new StartQueryExecutionCommand({
          QueryString: query,
          ResultConfiguration: {
            OutputLocation: `s3://${bucketName}/athena-results/`,
          },
          WorkGroup: "primary", // Use default workgroup
        })
      );

      console.log(`✓ Query started: ${queryResponse.QueryExecutionId}`);
      console.log(`  Query: ${query}`);
      console.log(`\nWaiting for query to complete...`);

      // Poll for completion
      let completed = false;
      let attempts = 0;
      while (!completed && attempts < 30) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        const statusResponse = await athenaClient.send(
          new GetQueryExecutionCommand({
            QueryExecutionId: queryResponse.QueryExecutionId,
          })
        );

        const state = statusResponse.QueryExecution?.Status?.State;
        if (state === "SUCCEEDED") {
          console.log("✓ Partition repair completed successfully!");
          completed = true;
        } else if (state === "FAILED" || state === "CANCELLED") {
          console.log(`✗ Query ${state.toLowerCase()}`);
          const reason = statusResponse.QueryExecution?.Status?.StateChangeReason;
          if (reason) console.log(`  Reason: ${reason}`);
          completed = true;
        }
        attempts++;
      }

      if (!completed) {
        console.log("⚠ Query is still running. Check Athena console for results.");
      }

    } catch (athenaError: any) {
      console.log(`⚠ Could not run MSCK REPAIR via Athena: ${athenaError.message}`);
      console.log(`\nYou can manually run this query in Athena:`);
      console.log(`  MSCK REPAIR TABLE ${databaseName}.${tableName}`);
    }

    // Check partitions again after repair
    console.log(`\nChecking partitions after repair...`);
    try {
      const partitionsAfter = await glueClient.send(
        new GetPartitionsCommand({
          DatabaseName: databaseName,
          TableName: tableName,
        })
      );

      console.log(`Partitions found: ${partitionsAfter.Partitions?.length || 0}`);
      if (partitionsAfter.Partitions && partitionsAfter.Partitions.length > 0) {
        console.log("✓ Partitions are now registered!");
        console.log("\nYou should now be able to query the table in Athena.");
      } else {
        console.log("⚠ Still no partitions found.");
        console.log("\nPossible issues:");
        console.log("1. Data might not be partitioned (check S3 structure)");
        console.log("2. Partition structure doesn't match table definition");
        console.log("3. Data location is incorrect");
      }
    } catch (e: any) {
      console.log(`⚠ Could not verify partitions: ${e.message}`);
    }

  } catch (error: any) {
    if (error.name === "EntityNotFoundException") {
      console.log(`✗ Table ${databaseName}.${tableName} does not exist`);
    } else {
      console.error(`✗ Error: ${error.message}`);
    }
  }
}

repairPartitions().catch(console.error);

