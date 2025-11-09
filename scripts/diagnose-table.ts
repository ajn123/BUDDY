import { Resource } from "sst";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { GlueClient, GetTableCommand, GetPartitionsCommand } from "@aws-sdk/client-glue";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";

const s3Client = new S3Client({ region: "us-east-1" });
const glueClient = new GlueClient({ region: "us-east-1" });
const athenaClient = new AthenaClient({ region: "us-east-1" });

async function diagnoseTable() {
  const databaseName = "buddysystem";
  const tableName = "users";
  const bucketName = Resource.BUDDYBucket.name;
  const dataPath = `processed/${tableName}/`;

  console.log("=".repeat(60));
  console.log("TABLE DIAGNOSTICS");
  console.log("=".repeat(60));
  console.log(`Table: ${databaseName}.${tableName}`);
  console.log(`Bucket: ${bucketName}`);
  console.log(`Data Path: s3://${bucketName}/${dataPath}\n`);

  // 1. Check table definition
  console.log("1. CHECKING TABLE DEFINITION");
  console.log("-".repeat(60));
  try {
    const tableResponse = await glueClient.send(
      new GetTableCommand({
        DatabaseName: databaseName,
        Name: tableName,
      })
    );

    const table = tableResponse.Table;
    console.log(`✓ Table exists`);
    console.log(`  Location: ${table?.StorageDescriptor?.Location}`);
    console.log(`  Input Format: ${table?.StorageDescriptor?.InputFormat}`);
    console.log(`  Output Format: ${table?.StorageDescriptor?.OutputFormat}`);
    console.log(`  Serde: ${table?.StorageDescriptor?.SerdeInfo?.SerializationLibrary}`);
    
    const partitionKeys = table?.PartitionKeys || [];
    console.log(`  Partition Keys: ${partitionKeys.length > 0 ? partitionKeys.map(p => p.Name).join(", ") : "NONE"}`);
    
    if (partitionKeys.length === 0) {
      console.log(`  ⚠ WARNING: Table has NO partition keys defined!`);
      console.log(`     This means data should be in flat structure, not partitioned.`);
    }

    const columns = table?.StorageDescriptor?.Columns || [];
    console.log(`  Columns: ${columns.length}`);
    columns.slice(0, 5).forEach(col => {
      console.log(`    - ${col.Name} (${col.Type})`);
    });
    if (columns.length > 5) {
      console.log(`    ... and ${columns.length - 5} more`);
    }

  } catch (error: any) {
    console.log(`✗ Error getting table: ${error.message}`);
    return;
  }

  // 2. Check S3 data structure
  console.log(`\n2. CHECKING S3 DATA STRUCTURE`);
  console.log("-".repeat(60));
  
  try {
    // List top-level in the data path
    const listResponse = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: dataPath,
        Delimiter: "/",
        MaxKeys: 100,
      })
    );

    const commonPrefixes = listResponse.CommonPrefixes || [];
    const objects = listResponse.Contents || [];

    console.log(`Found ${commonPrefixes.length} directories (potential partitions)`);
    console.log(`Found ${objects.length} files at root level`);

    if (commonPrefixes.length > 0) {
      console.log(`\nPartition directories found:`);
      commonPrefixes.slice(0, 10).forEach((prefix, i) => {
        const partitionPath = prefix.Prefix?.replace(dataPath, "");
        console.log(`  ${i + 1}. ${partitionPath}`);
      });
      if (commonPrefixes.length > 10) {
        console.log(`  ... and ${commonPrefixes.length - 10} more`);
      }
    }

    if (objects.length > 0 && commonPrefixes.length === 0) {
      console.log(`\n⚠ WARNING: Files found at root level (not in partitions):`);
      objects.slice(0, 5).forEach((obj, i) => {
        console.log(`  ${i + 1}. ${obj.Key?.replace(dataPath, "")} (${obj.Size} bytes)`);
      });
      console.log(`\n  This suggests data was written WITHOUT partitions.`);
    }

    // Check inside a partition directory if one exists
    if (commonPrefixes.length > 0) {
      const firstPartition = commonPrefixes[0].Prefix;
      if (firstPartition) {
        console.log(`\nChecking inside first partition: ${firstPartition}`);
        const partitionList = await s3Client.send(
          new ListObjectsV2Command({
            Bucket: bucketName,
            Prefix: firstPartition,
            MaxKeys: 10,
          })
        );
        
        const partitionFiles = partitionList.Contents || [];
        console.log(`  Found ${partitionFiles.length} file(s) in this partition`);
        if (partitionFiles.length > 0) {
          console.log(`  Sample file: ${partitionFiles[0].Key?.split("/").pop()}`);
          console.log(`  File size: ${partitionFiles[0].Size} bytes`);
        }
      }
    }

  } catch (error: any) {
    console.log(`✗ Error checking S3: ${error.message}`);
  }

  // 3. Check registered partitions
  console.log(`\n3. CHECKING REGISTERED PARTITIONS`);
  console.log("-".repeat(60));
  
  try {
    const partitionsResponse = await glueClient.send(
      new GetPartitionsCommand({
        DatabaseName: databaseName,
        TableName: tableName,
      })
    );

    const partitions = partitionsResponse.Partitions || [];
    console.log(`Registered partitions: ${partitions.length}`);

    if (partitions.length === 0) {
      console.log(`⚠ WARNING: No partitions registered in Glue!`);
      console.log(`  This is why you can't see data in Athena.`);
      console.log(`\n  Possible causes:`);
      console.log(`  1. Data was written without partitions`);
      console.log(`  2. Partition structure doesn't match table definition`);
      console.log(`  3. MSCK REPAIR TABLE hasn't been run or failed`);
    } else {
      console.log(`\nSample partitions:`);
      partitions.slice(0, 5).forEach((p, i) => {
        const values = p.Values || [];
        console.log(`  ${i + 1}. ${values.join("/")}`);
        console.log(`     Location: ${p.StorageDescriptor?.Location}`);
      });
    }

  } catch (error: any) {
    console.log(`✗ Error getting partitions: ${error.message}`);
  }

  // 4. Try a test query
  console.log(`\n4. TESTING ATHENA QUERY`);
  console.log("-".repeat(60));
  
  try {
    const testQuery = `SELECT COUNT(*) as row_count FROM ${databaseName}.${tableName} LIMIT 1`;
    console.log(`Running: ${testQuery}`);
    
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: testQuery,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    console.log(`✓ Query started: ${queryResponse.QueryExecutionId}`);
    console.log(`  Check Athena console for results or wait for completion...`);

  } catch (error: any) {
    console.log(`⚠ Could not start test query: ${error.message}`);
  }

  // 5. Recommendations
  console.log(`\n5. RECOMMENDATIONS`);
  console.log("-".repeat(60));
  
  console.log(`\nIf no partitions are registered:`);
  console.log(`  1. Run: MSCK REPAIR TABLE ${databaseName}.${tableName};`);
  console.log(`  2. If that doesn't work, check if partition structure matches:`);
  console.log(`     Expected: year=X/month=Y/day=Z/`);
  console.log(`     Actual: Check S3 structure above`);
  
  console.log(`\nIf table has no partition keys but data is partitioned:`);
  console.log(`  - The table definition needs to be updated`);
  console.log(`  - Or data needs to be rewritten without partitions`);
  
  console.log(`\nIf data is at root level (not partitioned):`);
  console.log(`  - Table should have no partition keys`);
  console.log(`  - Query should work directly`);
  
  console.log("\n" + "=".repeat(60));
}

diagnoseTable().catch(console.error);

