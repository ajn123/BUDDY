import { Resource } from "sst";
import { GlueClient, GetTableCommand, GetPartitionsCommand } from "@aws-sdk/client-glue";

const glueClient = new GlueClient({ region: "us-east-1" });

async function checkTable() {
  const databaseName = "buddysystem";
  const tableName = "users";
  const bucketName = Resource.BUDDYBucket.name;

  console.log(`Checking table: ${databaseName}.${tableName}`);
  console.log(`Bucket: ${bucketName}`);

  try {
    // Check if table exists
    const tableResponse = await glueClient.send(
      new GetTableCommand({
        DatabaseName: databaseName,
        Name: tableName,
      })
    );

    console.log("\n✓ Table exists in Glue Data Catalog");
    console.log(`Location: ${tableResponse.Table?.StorageDescriptor?.Location}`);
    console.log(`Table Type: ${tableResponse.Table?.TableType}`);
    console.log(`Partition Keys:`, tableResponse.Table?.PartitionKeys?.map(p => p.Name));

    // Check partitions
    try {
      const partitionsResponse = await glueClient.send(
        new GetPartitionsCommand({
          DatabaseName: databaseName,
          TableName: tableName,
        })
      );

      console.log(`\nPartitions found: ${partitionsResponse.Partitions?.length || 0}`);
      if (partitionsResponse.Partitions && partitionsResponse.Partitions.length > 0) {
        console.log("Sample partitions:");
        partitionsResponse.Partitions.slice(0, 5).forEach((p, i) => {
          console.log(`  ${i + 1}. ${p.Values?.join("/")} - Location: ${p.StorageDescriptor?.Location}`);
        });
      } else {
        console.log("⚠ No partitions found - this might be why you don't see data in Athena");
      }
    } catch (partError: any) {
      console.log(`\n⚠ Error getting partitions: ${partError.message}`);
    }

  } catch (error: any) {
    if (error.name === "EntityNotFoundException") {
      console.log(`\n✗ Table ${databaseName}.${tableName} does NOT exist in Glue Data Catalog`);
      console.log("The ETL job may have failed to register the table.");
    } else {
      console.error(`\n✗ Error checking table: ${error.message}`);
    }
  }
}

checkTable().catch(console.error);

