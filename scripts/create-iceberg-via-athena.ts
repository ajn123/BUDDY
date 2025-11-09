import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";
import { getTableInfo, getGlueColumns, getGluePartitionKeys, loadSchemaJson } from "../schemas/load_schema";
import * as fs from "fs";
import * as path from "path";

const athenaClient = new AthenaClient({ region: process.env.AWS_REGION || "us-east-1" });

/**
 * Create Iceberg tables using Athena DDL
 * 
 * This creates Iceberg tables directly via Athena SQL, which is simpler than pyiceberg.
 * Glue Data Crawlers can then be used to automatically detect schema changes in raw data.
 * 
 * Usage:
 *   npx tsx scripts/create-iceberg-via-athena.ts questions-schema.json
 *   npx tsx scripts/create-iceberg-via-athena.ts --all
 */

function buildIcebergCreateTableDDL(
  schemaFileName: string,
  bucketName: string,
  databaseName: string
): string {
  const schema = loadSchemaJson(schemaFileName);
  const partitionKeys = getGluePartitionKeys(schemaFileName);
  const tableName = schema.tableName;
  const tableLocation = `s3://${bucketName}/processed/${tableName}/`;

  // Build column definitions from full schema
  // Use lowercase types as shown in AWS docs examples
  // Note: Iceberg tables don't support NOT NULL constraints in CREATE TABLE
  const columnDefs = schema.columns.map(col => {
    let colType = col.type.toLowerCase();
    // Convert types for Iceberg compatibility (use lowercase as per AWS docs)
    if (colType === "string") colType = "string";
    if (colType === "int") colType = "int";
    if (colType === "bigint") colType = "bigint";
    if (colType === "double") colType = "double";
    if (colType === "boolean") colType = "boolean";
    if (colType === "timestamp") colType = "timestamp";
    if (colType === "date") colType = "date";
    
    // Iceberg doesn't support NOT NULL or COMMENT in CREATE TABLE column definitions
    // Nullable and comments are handled by the Iceberg schema metadata
    return `${col.name} ${colType}`;
  }).join(", ");

  // Build partition specification if partition keys exist
  // PARTITIONED BY uses column names only (no types, no functions in this context)
  let partitionClause = "";
  if (partitionKeys.length > 0) {
    const partitionCols = partitionKeys.map(pk => {
      // Check if the name contains a function (has parentheses)
      // Examples: "bucket(16, id)", "truncate(10, column)"
      if (pk.name.includes("(") && pk.name.includes(")")) {
        // It's a function - use as-is
        return pk.name;
      } else {
        // It's a simple column - just the column name
        return pk.name;
      }
    }).join(", ");
    partitionClause = ` PARTITIONED BY (${partitionCols})`;
  }
  
  // Build TBLPROPERTIES (required for Iceberg tables)
  // Only include supported properties for Athena Iceberg tables
  const compressionType = schema.tableProperties?.compressionType || "snappy";
  const tableProperties = [
    `'table_type'='ICEBERG'`,
    `'format'='parquet'`,
    `'write_compression'='${compressionType}'`,
  ].join(", ");

  // Athena Iceberg table syntax (as per AWS docs example)
  // Format: CREATE TABLE ... (columns) PARTITIONED BY (...) LOCATION 's3://...' TBLPROPERTIES (...)
  // Note: PARTITIONED BY must come before LOCATION
  // Note: No newlines in the actual DDL string - only format for console output
  const ddl = `CREATE TABLE ${databaseName}.${tableName} (${columnDefs})${partitionClause} LOCATION '${tableLocation}' TBLPROPERTIES (${tableProperties})`;

  return ddl;
}

async function createIcebergTable(schemaFileName: string) {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";
  
  const schema = loadSchemaJson(schemaFileName);
  const tableName = schema.tableName;

  console.log(`\nCreating Iceberg table: ${databaseName}.${tableName}`);
  console.log(`Schema file: ${schemaFileName}`);
  console.log(`Bucket: ${bucketName}\n`);

  // Build the CREATE TABLE DDL
  const ddl = buildIcebergCreateTableDDL(schemaFileName, bucketName, databaseName);
  
  // Format DDL for console output (add newlines for readability)
  const formattedDdl = ddl
    .replace(/CREATE TABLE /g, "CREATE TABLE\n  ")
    .replace(/ \(/g, " (\n    ")
    .replace(/, /g, ",\n    ")
    .replace(/\) /g, "\n  )\n  ")
    .replace(/PARTITIONED BY \(/g, "PARTITIONED BY (\n    ")
    .replace(/LOCATION /g, "\nLOCATION ")
    .replace(/TBLPROPERTIES \(/g, "\nTBLPROPERTIES (\n    ")
    .replace(/\)$/g, "\n  )");
  
  console.log("DDL Statement:");
  console.log("-".repeat(60));
  console.log(formattedDdl);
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
        console.log(`\nTable: ${databaseName}.${tableName}`);
        console.log(`Location: s3://${bucketName}/processed/${tableName}/`);
        console.log(`\nYou can now query it using:`);
        console.log(`  SELECT * FROM ${databaseName}.${tableName} LIMIT 10;`);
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
      console.error(`\n  The Iceberg table may already exist.`);
      console.error(`  To recreate it, first drop it: DROP TABLE ${databaseName}.${tableName};`);
    }
  }
}

async function createAllIcebergTables() {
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
      await createIcebergTable(schemaFile);
    } catch (error: any) {
      console.error(`\n✗ Failed to create table from ${schemaFile}: ${error.message}`);
    }
  }
}

// Parse command line arguments
const args = process.argv.slice(2);

if (args.includes("--all") || args.includes("-a")) {
  createAllIcebergTables().catch(console.error);
} else if (args.length > 0) {
  const schemaFile = args[0];
  if (!schemaFile.endsWith("-schema.json")) {
    console.error("Error: Schema file must end with '-schema.json'");
    process.exit(1);
  }
  createIcebergTable(schemaFile).catch(console.error);
} else {
  console.log("Usage:");
  console.log("  npx tsx scripts/create-iceberg-via-athena.ts <schema-file>");
  console.log("  npx tsx scripts/create-iceberg-via-athena.ts --all");
  console.log("\nExample:");
  console.log("  npx tsx scripts/create-iceberg-via-athena.ts questions-schema.json");
  process.exit(1);
}

