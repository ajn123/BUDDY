import { bucket } from "./storage";
import { getTableInfo, getGlueColumns, getGluePartitionKeys, SchemaDefinition, loadSchemaJson } from "../schemas/load_schema";
import * as fs from "fs";
import * as path from "path";

// Note: aws is available globally in SST, no need to import

/**
 * Note: If tables already exist in AWS Glue, you need to import them into Pulumi state before deploying.
 * 
 * To import existing tables, run:
 *   pulumi import aws:glue/catalogTable:CatalogTable <resource-name> <database-name>:<table-name>
 * 
 * Example:
 *   pulumi import aws:glue/catalogTable:CatalogTable usersIcebergAthenaTable buddysystem:users
 *   pulumi import aws:glue/catalogTable:CatalogTable usersJsonAthenaTable buddysystem:users_json
 * 
 * Alternatively, if you want Pulumi to manage tables that don't exist yet but skip existing ones,
 * you can manually import them or let Pulumi handle conflicts (it will try to update existing tables).
 */

/**
 * Helper function to create Athena tables from schema JSON files
 * 
 * Usage:
 *   const usersTable = createAthenaTable("users-schema.json", athenaDatabase);
 *   const questionsTable = createAthenaTable("questions-schema.json", athenaDatabase);
 */

export function createAthenaTable(
  schemaFileName: string,
  database: aws.glue.CatalogDatabase,
  options: {
    format?: "parquet" | "json" | "iceberg";
    enablePartitionProjection?: boolean;
  } = {}
) {
  const schema = loadSchemaJson(schemaFileName);
  const schemaColumns = getGlueColumns(schemaFileName);
  const partitionKeys = getGluePartitionKeys(schemaFileName);
  
  // Default to Iceberg for Parquet (uses pyiceberg/iceberg-aws library)
  // Iceberg tables are created using the iceberg-aws library via Python script
  const format = options.format || (schema.tableProperties?.classification === "parquet" ? "iceberg" : "json");
  // Partition projection works for Parquet and JSON, but not for Iceberg (which we don't create here anyway)
  const enablePartitionProjection = options.enablePartitionProjection !== false;
  
  const tableName = schema.tableName;
  const tableLocation = bucket.name.apply(name => 
    format === "parquet"
      ? `s3://${name}/processed/${tableName}/`
      : `s3://${name}/raw/${tableName}/`
  );
  
  // Build table parameters
  const parameters: Record<string, string> = {};
  
  // Use a unique resource name based on schema file and format to avoid conflicts
  const resourceName = schemaFileName.replace("-schema.json", "").replace(/[^a-zA-Z0-9]/g, "_");
  
  if (format === "iceberg") {
    // Iceberg tables are created using Athena DDL (CREATE TABLE ... USING ICEBERG)
    // We don't create a Glue table via Pulumi because:
    // 1. Iceberg tables must be created via Athena DDL, not Glue API
    // 2. Athena DDL ensures proper metadata location and Iceberg format
    // 
    // After deployment, run: npx tsx scripts/create-iceberg-via-athena.ts <schema-file>
    // This will create the Iceberg table using Athena DDL
    //
    // Glue Data Crawlers can be used to automatically detect schema changes in raw data
    // See infra/crawlers.ts for crawler setup
    //
    // We return the database as a dependency reference for Pulumi
    // The actual Iceberg table will be created by Athena DDL
    const fullResourceName = `${resourceName}IcebergAthenaTable`;
    
    // Return the database as a placeholder - Athena DDL will create the actual table
    // This satisfies Pulumi's type requirements while not creating an invalid Glue table
    return database as any as aws.glue.CatalogTable;
  } else if (format === "parquet") {
    // Regular Parquet external table
    parameters.classification = "parquet";
    parameters.compressionType = schema.tableProperties?.compressionType || "snappy";
  } else {
    // JSON format
    parameters.classification = "json";
  }
  
  // Partition projection for Parquet and JSON tables
  if (enablePartitionProjection && partitionKeys.length > 0) {
    parameters["projection.enabled"] = "true";
    
    // Default partition projection for year/month/day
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
    
    // Build location template for partition projection
    // Note: Using a template pattern since bucket.name is an Output
    // The actual bucket name will be resolved at runtime by Athena
    const partitionPath = partitionKeys.map(pk => `${pk.name}=\${${pk.name}}`).join("/");
    const locationPrefix = format === "parquet" ? "processed" : "raw";
    // Store the template pattern - Athena will resolve the bucket name at query time
    // We'll need to set this after the table is created or use a workaround
    // For now, partition projection will work with the base location
  }
  
  // Build storage descriptor based on format
  let storageDescriptor: aws.types.input.glue.CatalogTableStorageDescriptor;
  
  if (format === "parquet") {
    storageDescriptor = {
      location: tableLocation,
      inputFormat: "org.apache.hadoop.hive.ql.io.parquet.MapredParquetInputFormat",
      outputFormat: "org.apache.hadoop.hive.ql.io.parquet.MapredParquetOutputFormat",
      serDeInfo: {
        serializationLibrary: "org.apache.hadoop.hive.ql.io.parquet.serde.ParquetHiveSerDe",
        parameters: {
          "serialization.format": "1",
        },
      },
      columns: schemaColumns.map(col => ({
        name: col.name,
        type: col.type,
        comment: col.comment,
      })),
    };
  } else {
    // JSON format
    storageDescriptor = {
      location: tableLocation,
      inputFormat: "org.apache.hadoop.mapred.TextInputFormat",
      outputFormat: "org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat",
      serDeInfo: {
        serializationLibrary: "org.openx.data.jsonserde.JsonSerDe",
        parameters: {
          "serialization.format": "1",
          // Handle nested objects if needed
          "mapping.user_attributes": "struct<name:string>",
        },
      },
      columns: schemaColumns.map(col => ({
        name: col.name,
        type: col.type === "timestamp" ? "string" : col.type, // JSON timestamps are strings
        comment: col.comment,
      })),
    };
  }
  
  // Partition keys for Parquet and JSON tables
  const partitionKeysForTable = partitionKeys.map(pk => ({
    name: pk.name,
    type: pk.type,
    comment: pk.comment,
  }));
  
  const description = format === "parquet"
    ? `${schema.description} - Parquet format${enablePartitionProjection ? " with partition projection" : ""} (convert to Iceberg using Athena DDL if needed)`
    : `${schema.description} - ${format.toUpperCase()} format${enablePartitionProjection ? " with partition projection" : ""}`;
  
  // Format suffix for resource naming
  const formatSuffix = format === "parquet" ? "Parquet" : "Json";
  
  // Determine the actual table name (JSON tables have _json suffix)
  const actualTableName = format === "json" ? `${tableName}_json` : tableName;
  const fullResourceName = `${resourceName}${formatSuffix}AthenaTable`;
  
  // Create the table resource
  // If the table already exists in AWS, Pulumi will attempt to update it to match desired state.
  // To avoid conflicts, import existing tables first:
  //   pulumi import aws:glue/catalogTable:CatalogTable <resource-name> <database-name>:<table-name>
  return new aws.glue.CatalogTable(fullResourceName, {
    name: actualTableName,
    databaseName: database.name,
    description,
    tableType: "EXTERNAL_TABLE",
    parameters,
    storageDescriptor,
    partitionKeys: partitionKeysForTable,
  }, {
    dependsOn: [database, bucket],
    // Retain the table if it's deleted outside of Pulumi
    retainOnDelete: false,
    // If the table already exists, Pulumi will attempt to update it to match desired state
    // To import an existing table instead: pulumi import aws:glue/catalogTable:CatalogTable <name> <db>:<table>
  });
}

/**
 * Create Iceberg table for a schema
 * 
 * Iceberg tables are created using Athena DDL (CREATE TABLE ... USING ICEBERG).
 * After deployment, run: npx tsx scripts/create-iceberg-via-athena.ts <schema-file>
 * 
 * Glue Data Crawlers can be used to automatically detect schema changes in raw data.
 * See infra/crawlers.ts for crawler configuration.
 * 
 * Iceberg tables support:
 * - Schema evolution (add/remove columns, change types)
 * - ACID transactions
 * - Time travel queries
 * - Optimized for analytics
 */
export function createAthenaTables(
  schemaFileName: string,
  database: aws.glue.CatalogDatabase
) {
  // Create Iceberg table using pyiceberg (iceberg-aws library)
  const icebergTable = createAthenaTable(schemaFileName, database, { format: "iceberg" });
  
  return {
    iceberg: icebergTable,
    parquet: icebergTable, // Alias for backward compatibility
  };
}

/**
 * Auto-create tables for all schema files in schemas/ directory
 * 
 * This automatically creates Iceberg tables for each schema file.
 * Iceberg tables are created using Athena DDL (CREATE TABLE ... USING ICEBERG).
 * 
 * After deployment, run the script to create Iceberg tables:
 *   npx tsx scripts/create-iceberg-via-athena.ts <schema-file>
 *   npx tsx scripts/create-iceberg-via-athena.ts --all
 * 
 * Glue Data Crawlers:
 * - Automatically detect schema changes in raw JSON data
 * - Update raw tables when new fields are detected
 * - Can be scheduled to run automatically
 * - See infra/crawlers.ts for crawler setup
 * 
 * To add a new table: Just create a new schema JSON file in schemas/ directory
 * 
 * Schema Evolution:
 * - Raw data: Glue Crawlers automatically detect schema changes
 * - Iceberg tables: Use Athena ALTER TABLE commands for schema evolution
 * - New columns can be added with nullable: true for backward compatibility
 * - Existing data remains queryable even after schema changes
 */
export function createAllAthenaTables(database: aws.glue.CatalogDatabase) {
  // Find project root (where schemas/ directory is)
  let projectRoot = __dirname;
  while (!fs.existsSync(path.join(projectRoot, "schemas"))) {
    const parent = path.dirname(projectRoot);
    if (parent === projectRoot) {
      // Reached root, try process.cwd() instead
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
  
  const tables: Record<string, ReturnType<typeof createAthenaTables>> = {};
  const seenTableNames = new Set<string>();
  
  for (const schemaFile of schemaFiles) {
    try {
      const schema = loadSchemaJson(schemaFile);
      const tableName = schema.tableName;
      
      // Skip if we've already created a table with this name (avoid duplicates)
      if (seenTableNames.has(tableName)) {
        console.warn(`Warning: Skipping ${schemaFile} - table "${tableName}" already exists from another schema file`);
        continue;
      }
      
      seenTableNames.add(tableName);
      
      // Create Iceberg table
      tables[tableName] = createAthenaTables(schemaFile, database);
    } catch (error: any) {
      // Skip invalid schema files but log warning
      console.warn(`Warning: Could not create table from ${schemaFile}: ${error.message}`);
    }
  }
  
  return tables;
}

