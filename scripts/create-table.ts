import { Resource } from "sst";
import { GlueClient, CreateTableCommand, GetDatabaseCommand } from "@aws-sdk/client-glue";
import { loadSchemaJson, getGlueColumns, getGluePartitionKeys } from "../schemas/load_schema";
import * as fs from "fs";
import * as path from "path";

const glueClient = new GlueClient({ region: "us-east-1" });

/**
 * Create an Athena table from a schema JSON file
 * 
 * Usage:
 *   npx tsx scripts/create-table.ts users-schema.json
 *   npx tsx scripts/create-table.ts users-schema.json --format json
 *   npx tsx scripts/create-table.ts users-schema.json --format parquet
 */

async function createTable(schemaFileName: string, format: "parquet" | "json" = "parquet") {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";
  
  console.log(`Creating ${format} table from schema: ${schemaFileName}`);
  
  // Load schema
  const schema = loadSchemaJson(schemaFileName);
  const columns = getGlueColumns(schemaFileName);
  const partitionKeys = getGluePartitionKeys(schemaFileName);
  
  const tableName = format === "json" ? `${schema.tableName}_json` : schema.tableName;
  const tableLocation = format === "parquet"
    ? `s3://${bucketName}/processed/${schema.tableName}/`
    : `s3://${bucketName}/raw/${schema.tableName}/`;
  
  // Check if database exists
  try {
    await glueClient.send(
      new GetDatabaseCommand({ Name: databaseName })
    );
    console.log(`✓ Database ${databaseName} exists`);
  } catch (error: any) {
    if (error.name === "EntityNotFoundException") {
      console.log(`✗ Database ${databaseName} does not exist. Please deploy infrastructure first.`);
      process.exit(1);
    }
    throw error;
  }
  
  // Build parameters
  const parameters: Record<string, string> = {
    classification: format,
  };
  
  if (format === "parquet") {
    parameters.compressionType = schema.tableProperties?.compressionType || "snappy";
  }
  
  // Add partition projection if partitions exist
  if (partitionKeys.length > 0) {
    parameters["projection.enabled"] = "true";
    
    if (partitionKeys.some(pk => pk.name === "year")) {
      parameters["projection.year.type"] = "integer";
      parameters["projection.year.range"] = "2020,2030";
      parameters["projection.year.interval"] = "1";
    }
    if (partitionKeys.some(pk => pk.name === "month")) {
      parameters["projection.month.type"] = "integer";
      parameters["projection.month.range"] = "1,12";
      parameters["projection.month.interval"] = "1";
    }
    if (partitionKeys.some(pk => pk.name === "day")) {
      parameters["projection.day.type"] = "integer";
      parameters["projection.day.range"] = "1,31";
      parameters["projection.day.interval"] = "1";
    }
    
    const partitionPath = partitionKeys.map(pk => `${pk.name}=\${${pk.name}}`).join("/");
    parameters["storage.location.template"] = 
      `s3://${bucketName}/${format === "parquet" ? "processed" : "raw"}/${schema.tableName}/${partitionPath}/`;
  }
  
  // Build storage descriptor
  let storageDescriptor: any;
  
  if (format === "parquet") {
    storageDescriptor = {
      Location: tableLocation,
      InputFormat: "org.apache.hadoop.hive.ql.io.parquet.MapredParquetInputFormat",
      OutputFormat: "org.apache.hadoop.hive.ql.io.parquet.MapredParquetOutputFormat",
      SerdeInfo: {
        SerializationLibrary: "org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe",
        Parameters: {
          "serialization.format": "1",
        },
      },
      Columns: columns.map(col => ({
        Name: col.name,
        Type: col.type,
        Comment: col.comment,
      })),
    };
  } else {
    storageDescriptor = {
      Location: tableLocation,
      InputFormat: "org.apache.hadoop.mapred.TextInputFormat",
      OutputFormat: "org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat",
      SerdeInfo: {
        SerializationLibrary: "org.openx.data.jsonserde.JsonSerDe",
        Parameters: {
          "serialization.format": "1",
          "mapping.user_attributes": "struct<name:string>",
        },
      },
      Columns: columns.map(col => ({
        Name: col.name,
        Type: col.type === "timestamp" ? "string" : col.type,
        Comment: col.comment,
      })),
    };
  }
  
  try {
    await glueClient.send(
      new CreateTableCommand({
        DatabaseName: databaseName,
        TableInput: {
          Name: tableName,
          Description: `${schema.description} - ${format.toUpperCase()} format`,
          TableType: "EXTERNAL_TABLE",
          Parameters: parameters,
          StorageDescriptor: storageDescriptor,
          PartitionKeys: partitionKeys.map(pk => ({
            Name: pk.name,
            Type: pk.type,
            Comment: pk.comment,
          })),
        },
      })
    );
    
    console.log(`✓ Successfully created table: ${databaseName}.${tableName}`);
    console.log(`  Location: ${tableLocation}`);
    console.log(`  Format: ${format}`);
    console.log(`  Partitions: ${partitionKeys.length > 0 ? partitionKeys.map(pk => pk.name).join(", ") : "none"}`);
    
    if (partitionKeys.length > 0) {
      console.log(`  ✓ Partition projection enabled - no MSCK REPAIR needed!`);
    }
    
  } catch (error: any) {
    if (error.name === "AlreadyExistsException") {
      console.log(`⚠ Table ${databaseName}.${tableName} already exists`);
      console.log(`  Use AWS Console or CLI to update it if needed`);
    } else {
      console.error(`✗ Error creating table: ${error.message}`);
      throw error;
    }
  }
}

// Parse command line arguments
const args = process.argv.slice(2);
const schemaFile = args[0];
const formatArg = args.find(arg => arg.startsWith("--format="))?.split("=")[1] as "parquet" | "json" | undefined;

if (!schemaFile) {
  console.log("Usage: npx tsx scripts/create-table.ts <schema-file> [--format=parquet|json]");
  console.log("\nExample:");
  console.log("  npx tsx scripts/create-table.ts users-schema.json");
  console.log("  npx tsx scripts/create-table.ts users-schema.json --format=json");
  process.exit(1);
}

if (!schemaFile.endsWith("-schema.json")) {
  console.log("⚠ Warning: Schema file should be named *-schema.json");
}

const format = formatArg || (schemaFile.includes("json") ? "json" : "parquet");

createTable(schemaFile, format).catch(console.error);

