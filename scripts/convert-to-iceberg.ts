import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";
import { getTableInfo, getGlueColumns, getGluePartitionKeys, loadSchemaJson } from "../schemas/load_schema";
import * as fs from "fs";
import * as path from "path";

const athenaClient = new AthenaClient({ region: process.env.AWS_REGION || "us-east-1" });

/**
 * Convert a Parquet table to Iceberg format using Athena DDL
 * 
 * Iceberg tables must be created using Athena DDL, not via Glue parameters.
 * This script converts existing Parquet tables to Iceberg format.
 * 
 * Usage:
 *   npx tsx scripts/convert-to-iceberg.ts questions-schema.json
 *   npx tsx scripts/convert-to-iceberg.ts --all
 */

function buildIcebergCreateTableDDL(
  schemaFileName: string,
  bucketName: string,
  databaseName: string
): string {
  const schema = loadSchemaJson(schemaFileName);
  const schemaColumns = getGlueColumns(schemaFileName);
  const partitionKeys = getGluePartitionKeys(schemaFileName);
  const tableName = schema.tableName;
  const tableLocation = `s3://${bucketName}/processed/${tableName}/`;

  // Build column definitions
  const columnDefs = schemaColumns.map(col => {
    let colType = col.type.toUpperCase();
    // Convert some types for Iceberg compatibility
    if (colType === "STRING") colType = "VARCHAR";
    if (colType === "INT") colType = "INTEGER";
    
    const nullable = col.nullable !== false ? "" : " NOT NULL";
    const comment = col.comment ? ` COMMENT '${col.comment.replace(/'/g, "''")}'` : "";
    return `  ${col.name} ${colType}${nullable}${comment}`;
  }).join(",\n");

  // Build partition specification if partition keys exist
  let partitionSpec = "";
  if (partitionKeys.length > 0) {
    const partitionCols = partitionKeys.map(pk => pk.name).join(", ");
    partitionSpec = `\nPARTITIONED BY (${partitionCols})`;
  }

  // Build table properties
  const tableProperties = [
    "'write_target_data_file_size_bytes'='536870912'", // 512MB
    "'write_parquet_compression_codec'='snappy'",
    "'write_parquet_row_group_size_bytes'='134217728'", // 128MB
    "'write_parquet_page_size_bytes'='1048576'", // 1MB
  ].join(",\n    ");

  const ddl = `CREATE TABLE ${databaseName}.${tableName}_iceberg (
${columnDefs}
)
USING ICEBERG
LOCATION '${tableLocation}'
TBLPROPERTIES (
    ${tableProperties}
)${partitionSpec}`;

  return ddl;
}

async function convertTableToIceberg(schemaFileName: string) {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";
  
  const schema = loadSchemaJson(schemaFileName);
  const tableName = schema.tableName;
  const icebergTableName = `${tableName}_iceberg`;

  console.log(`\nConverting table: ${tableName} to Iceberg format`);
  console.log(`Target table: ${icebergTableName}`);
  console.log(`Database: ${databaseName}`);
  console.log(`Bucket: ${bucketName}\n`);

  // Build the CREATE TABLE DDL
  const ddl = buildIcebergCreateTableDDL(schemaFileName, bucketName, databaseName);
  
  console.log("DDL Statement:");
  console.log("-".repeat(60));
  console.log(ddl);
  console.log("-".repeat(60));
  console.log("\nExecuting DDL...\n");

  try {
    // Execute the CREATE TABLE statement
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: ddl,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    const queryExecutionId = queryResponse.QueryExecutionId;
    if (!queryExecutionId) {
      console.error("✗ Failed to start query execution");
      return;
    }

    console.log(`✓ Query started: ${queryExecutionId}`);
    console.log("Waiting for completion...\n");

    // Poll for completion
    let completed = false;
    let attempts = 0;
    const maxAttempts = 30; // 60 seconds max

    while (!completed && attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const statusResponse = await athenaClient.send(
        new GetQueryExecutionCommand({
          QueryExecutionId: queryExecutionId,
        })
      );

      const state = statusResponse.QueryExecution?.Status?.State;
      
      if (state === "SUCCEEDED") {
        console.log("✓ Iceberg table created successfully!");
        console.log(`\nTable: ${databaseName}.${icebergTableName}`);
        console.log(`You can now query it using:`);
        console.log(`  SELECT * FROM ${databaseName}.${icebergTableName} LIMIT 10;`);
        completed = true;
      } else if (state === "FAILED" || state === "CANCELLED") {
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
        console.error(`✗ Query ${state.toLowerCase()}`);
        console.error(`  Reason: ${reason}`);
        completed = true;
      }
      
      attempts++;
    }

    if (!completed) {
      console.log("⚠ Query is still running. Check Athena console for results.");
      console.log(`  Query Execution ID: ${queryExecutionId}`);
    }

  } catch (error: any) {
    console.error(`✗ Error: ${error.message}`);
    if (error.message?.includes("already exists")) {
      console.error("\n  The Iceberg table may already exist.");
      console.error(`  To recreate it, first drop it: DROP TABLE ${databaseName}.${icebergTableName};`);
    }
  }
}

async function convertAllTables() {
  // Find schemas directory
  let projectRoot = __dirname;
  while (!fs.existsSync(path.join(projectRoot, "schemas"))) {
    const parent = path.dirname(projectRoot);
    if (parent === projectRoot) {
      projectRoot = process.cwd();
      break;
    }
    projectRoot = parent;
  }
  
  const schemasDir = path.join(projectRoot, "schemas");
  
  if (!fs.existsSync(schemasDir)) {
    throw new Error(`Schemas directory not found: ${schemasDir}`);
  }
  
  const schemaFiles = fs.readdirSync(schemasDir)
    .filter(file => file.endsWith("-schema.json"))
    .map(file => file);

  console.log(`Found ${schemaFiles.length} schema files\n`);

  for (const schemaFile of schemaFiles) {
    try {
      await convertTableToIceberg(schemaFile);
    } catch (error: any) {
      console.error(`\n✗ Failed to convert ${schemaFile}: ${error.message}`);
    }
  }
}

// Parse command line arguments
const args = process.argv.slice(2);

if (args.includes("--all") || args.includes("-a")) {
  convertAllTables().catch(console.error);
} else if (args.length > 0) {
  const schemaFile = args[0];
  if (!schemaFile.endsWith("-schema.json")) {
    console.error("Error: Schema file must end with '-schema.json'");
    process.exit(1);
  }
  convertTableToIceberg(schemaFile).catch(console.error);
} else {
  console.log("Usage:");
  console.log("  npx tsx scripts/convert-to-iceberg.ts <schema-file>");
  console.log("  npx tsx scripts/convert-to-iceberg.ts --all");
  console.log("\nExample:");
  console.log("  npx tsx scripts/convert-to-iceberg.ts questions-schema.json");
  process.exit(1);
}

