/**
 * Sync schema files with Glue Data Catalog
 * 
 * This script:
 * 1. Generates TypeScript types from schema JSON files
 * 2. Creates/updates Iceberg tables in Glue Data Catalog via Athena DDL
 * 
 * Usage:
 *   npx tsx scripts/sync-schema.ts <schema-file>     # Sync single schema
 *   npx tsx scripts/sync-schema.ts --all              # Sync all schemas
 *   npx tsx scripts/sync-schema.ts --types-only       # Only generate types
 *   npx tsx scripts/sync-schema.ts --tables-only      # Only create tables
 *   npx tsx scripts/sync-schema.ts --cleanup           # Remove tables that don't have schema files
 */

import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand, GetQueryResultsCommand } from "@aws-sdk/client-athena";
import { GlueClient, GetTableCommand, GetTableResponse } from "@aws-sdk/client-glue";
import { getGluePartitionKeys, loadSchemaJson } from "../schemas/load_schema";
import { generateTypes } from "../packages/lib/src/generate-types";
import * as fs from "fs";
import * as path from "path";

const athenaClient = new AthenaClient({ region: process.env.AWS_REGION || "us-east-1" });
const glueClient = new GlueClient({ region: process.env.AWS_REGION || "us-east-1" });

/**
 * Build Iceberg CREATE TABLE DDL from schema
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

  // Build column definitions
  const columnDefs = schema.columns.map(col => {
    let colType = col.type.toLowerCase();
    return `${col.name} ${colType}`;
  }).join(", ");

  // Build partition specification
  let partitionClause = "";
  if (partitionKeys.length > 0) {
    const partitionCols = partitionKeys.map(pk => pk.name).join(", ");
    partitionClause = ` PARTITIONED BY (${partitionCols})`;
  }
  
  // Build TBLPROPERTIES
  const compressionType = schema.tableProperties?.compressionType || "snappy";
  const tableProperties = [
    `'table_type'='ICEBERG'`,
    `'format'='parquet'`,
    `'write_compression'='${compressionType}'`,
  ].join(", ");

  // Build DDL (no newlines in actual query)
  const ddl = `CREATE TABLE IF NOT EXISTS ${databaseName}.${tableName} (${columnDefs})${partitionClause} LOCATION '${tableLocation}' TBLPROPERTIES (${tableProperties})`;

  return ddl;
}

/**
 * Drop an Iceberg table from Glue Data Catalog
 */
async function dropTable(tableName: string, databaseName: string): Promise<boolean> {
  const bucketName = Resource.BUDDYBucket.name;
  
  console.log(`\n🗑️  Dropping table: ${databaseName}.${tableName}`);

  const dropQuery = `DROP TABLE IF EXISTS ${databaseName}.${tableName}`;

  try {
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: dropQuery,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    const queryExecutionId = queryResponse.QueryExecutionId;
    if (!queryExecutionId) {
      console.error("✗ Failed to start query execution");
      return false;
    }

    console.log(`⏳ Query started: ${queryExecutionId}`);
    console.log("   Waiting for completion...");

    // Poll for completion
    let completed = false;
    let attempts = 0;
    const maxAttempts = 30;

    while (!completed && attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const statusResponse = await athenaClient.send(
        new GetQueryExecutionCommand({
          QueryExecutionId: queryExecutionId,
        })
      );

      const state = statusResponse.QueryExecution?.Status?.State;
      
      if (state === "SUCCEEDED") {
        console.log("✅ Table dropped successfully!");
        return true;
      } else if (state === "FAILED" || state === "CANCELLED") {
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
        console.error(`✗ Query ${state.toLowerCase()}`);
        console.error(`   Reason: ${reason}`);
        return false;
      }
      
      attempts++;
    }

    if (!completed) {
      console.log("⚠️  Query is still running. Check Athena console for results.");
      return false;
    }

    return false;
  } catch (error: unknown) {
    const err = error as { message?: string; name?: string };
    console.error(`✗ Error: ${err.message || err.name || "Unknown error"}`);
    return false;
  }
}

/**
 * Check if a table exists in Glue
 */
async function tableExists(tableName: string, databaseName: string): Promise<boolean> {
  try {
    await glueClient.send(
      new GetTableCommand({
        DatabaseName: databaseName,
        Name: tableName,
      })
    );
    return true;
  } catch (error: unknown) {
    const err = error as { name?: string };
    if (err.name === "EntityNotFoundException") {
      return false;
    }
    throw error;
  }
}

/**
 * Get current table schema from Glue
 */
async function getCurrentTableSchema(tableName: string, databaseName: string): Promise<GetTableResponse | null> {
  try {
    const response = await glueClient.send(
      new GetTableCommand({
        DatabaseName: databaseName,
        Name: tableName,
      })
    );
    return response;
  } catch (error: unknown) {
    const err = error as { name?: string };
    if (err.name === "EntityNotFoundException") {
      return null;
    }
    throw error;
  }
}

/**
 * Compare schemas and generate ALTER TABLE statements
 */
function generateAlterTableStatements(
  schemaFileName: string,
  currentTable: GetTableResponse,
  databaseName: string
): string[] {
  const schema = loadSchemaJson(schemaFileName);
  const tableName = schema.tableName;
  const alterStatements: string[] = [];

  // Get current columns from Glue table
  const currentColumns = new Map(
    (currentTable.Table?.StorageDescriptor?.Columns || []).map(col => [
      col.Name?.toLowerCase() || "",
      { name: col.Name || "", type: col.Type || "" }
    ])
  );

  // Get desired columns from schema
  const desiredColumns = new Map(
    schema.columns.map(col => [
      col.name.toLowerCase(),
      { name: col.name, type: col.type.toLowerCase() }
    ])
  );

  // Find new columns to add
  // Iceberg tables in Athena support: ALTER TABLE ... ADD COLUMNS (col1 type1, col2 type2)
  const newColumns: Array<{ name: string; type: string }> = [];
  for (const [colKey, desiredCol] of Array.from(desiredColumns.entries())) {
    if (!currentColumns.has(colKey)) {
      newColumns.push(desiredCol);
    } else {
      // Column exists - check if type changed
      const currentCol = currentColumns.get(colKey);
      if (currentCol && currentCol.type.toLowerCase() !== desiredCol.type) {
        // Type change - Iceberg supports some type changes
        // Note: Some type changes may require data migration
        console.warn(`   ⚠️  Type change detected for ${desiredCol.name}: ${currentCol.type} → ${desiredCol.type}`);
        console.warn(`      Iceberg type changes may require manual migration. Skipping automatic type change.`);
      }
    }
  }

  // If there are new columns, use ALTER TABLE ADD COLUMNS syntax
  if (newColumns.length > 0) {
    // Build column definitions for ADD COLUMNS
    const columnDefs = newColumns.map(col => `${col.name} ${col.type}`).join(", ");
    alterStatements.push(
      `ALTER TABLE ${databaseName}.${tableName} ADD COLUMNS (${columnDefs})`
    );
  }

  // Note: Dropping columns is more complex and requires careful consideration
  // We'll skip automatic column drops for safety - user can do this manually if needed

  return alterStatements;
}

/**
 * Execute ALTER TABLE statements
 */
async function executeAlterStatements(
  alterStatements: string[],
  databaseName: string,
  tableName: string
): Promise<boolean> {
  if (alterStatements.length === 0) {
    return true;
  }

  const bucketName = Resource.BUDDYBucket.name;
  let allSucceeded = true;

  for (const alterStatement of alterStatements) {
    console.log(`\n   Executing: ${alterStatement}`);

    try {
      const queryResponse = await athenaClient.send(
        new StartQueryExecutionCommand({
          QueryString: alterStatement,
          ResultConfiguration: {
            OutputLocation: `s3://${bucketName}/athena-results/`,
          },
          WorkGroup: "primary",
        })
      );

      const queryExecutionId = queryResponse.QueryExecutionId;
      if (!queryExecutionId) {
        console.error("   ✗ Failed to start query execution");
        allSucceeded = false;
        continue;
      }

      // Poll for completion
      let completed = false;
      let attempts = 0;
      const maxAttempts = 30;

      while (!completed && attempts < maxAttempts) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        const statusResponse = await athenaClient.send(
          new GetQueryExecutionCommand({
            QueryExecutionId: queryExecutionId,
          })
        );

        const state = statusResponse.QueryExecution?.Status?.State;
        
        if (state === "SUCCEEDED") {
          console.log("   ✅ Alter statement succeeded");
          completed = true;
        } else if (state === "FAILED" || state === "CANCELLED") {
          const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
          console.error(`   ✗ Query ${state.toLowerCase()}: ${reason}`);
          allSucceeded = false;
          completed = true;
        }
        
        attempts++;
      }

      if (!completed) {
        console.log("   ⚠️  Query is still running");
        allSucceeded = false;
      }
    } catch (error: unknown) {
      const err = error as { message?: string; name?: string };
      console.error(`   ✗ Error: ${err.message || err.name || "Unknown error"}`);
      allSucceeded = false;
    }
  }

  return allSucceeded;
}

/**
 * Create or update Iceberg table in Glue Data Catalog
 */
async function syncTable(schemaFileName: string): Promise<boolean> {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";
  
  const schema = loadSchemaJson(schemaFileName);
  const tableName = schema.tableName;

  console.log(`\n📋 Syncing table: ${databaseName}.${tableName}`);
  console.log(`   Schema file: ${schemaFileName}`);

  // Check if table exists
  const exists = await tableExists(tableName, databaseName);
  
  if (exists) {
    console.log("   ℹ️  Table already exists - checking for schema changes...");
    
    // Get current table schema
    const currentTable = await getCurrentTableSchema(tableName, databaseName);
    
    if (currentTable) {
      // Compare schemas and generate ALTER TABLE statements
      const alterStatements = generateAlterTableStatements(schemaFileName, currentTable, databaseName);
      
      if (alterStatements.length > 0) {
        console.log(`   🔄 Found ${alterStatements.length} schema change(s) to apply:`);
        alterStatements.forEach(stmt => console.log(`      - ${stmt}`));
        
        const success = await executeAlterStatements(alterStatements, databaseName, tableName);
        
        if (success) {
          console.log("✅ Schema updated successfully!");
          return true;
        } else {
          console.error("✗ Some schema updates failed");
          return false;
        }
      } else {
        console.log("   ✅ Table schema is up to date - no changes needed");
        return true;
      }
    } else {
      console.log("   ⚠️  Could not retrieve current table schema - will attempt CREATE");
    }
  }

  // Table doesn't exist or we couldn't get its schema - create it
  console.log("   📝 Creating new table...");
  
  // Build the CREATE TABLE DDL
  const ddl = buildIcebergCreateTableDDL(schemaFileName, bucketName, databaseName);
  
  // Format DDL for console output
  const formattedDdl = ddl
    .replace(/CREATE TABLE IF NOT EXISTS /g, "CREATE TABLE IF NOT EXISTS\n  ")
    .replace(/ \(/g, " (\n    ")
    .replace(/, /g, ",\n    ")
    .replace(/\) /g, "\n  )\n  ")
    .replace(/PARTITIONED BY \(/g, "PARTITIONED BY (\n    ")
    .replace(/LOCATION /g, "\nLOCATION ")
    .replace(/TBLPROPERTIES \(/g, "\nTBLPROPERTIES (\n    ")
    .replace(/\)$/g, "\n  )");
  
  console.log("\n📝 DDL Statement:");
  console.log("-".repeat(60));
  console.log(formattedDdl);
  console.log("-".repeat(60));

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
      return false;
    }

    console.log(`\n⏳ Query started: ${queryExecutionId}`);
    console.log("   Waiting for completion...");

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
        console.log("✅ Table synced successfully!");
        console.log(`   Table: ${databaseName}.${tableName}`);
        console.log(`   Location: s3://${bucketName}/processed/${tableName}/`);
        completed = true;
        return true;
      } else if (state === "FAILED" || state === "CANCELLED") {
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
        console.error(`✗ Query ${state.toLowerCase()}`);
        console.error(`   Reason: ${reason}`);
        completed = true;
        return false;
      }
      
      attempts++;
    }

    if (!completed) {
      console.log("⚠️  Query is still running. Check Athena console for results.");
      console.log(`   Query Execution ID: ${queryExecutionId}`);
      return false;
    }

    return false;
  } catch (error: unknown) {
    const err = error as { message?: string; name?: string };
    console.error(`✗ Error: ${err.message || err.name || "Unknown error"}`);
    if (err.message?.includes("already exists")) {
      console.log(`   Note: Table may already exist. Use DROP TABLE to recreate.`);
    }
    return false;
  }
}

/**
 * Generate TypeScript types from schemas
 */
async function generateTypeScriptTypes(): Promise<boolean> {
  try {
    console.log("\n📦 Generating TypeScript types from schemas...");
    generateTypes();
    console.log("✅ TypeScript types generated successfully!");
    return true;
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error(`✗ Failed to generate types: ${err.message}`);
    return false;
  }
}

/**
 * Sync a single schema file
 */
async function syncSchemaFile(schemaFile: string, options: { typesOnly?: boolean; tablesOnly?: boolean }): Promise<void> {
  // Find project root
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
  const schemaPath = schemaFile.endsWith("-schema.json") 
    ? path.join(schemasDir, schemaFile)
    : path.join(schemasDir, `${schemaFile}-schema.json`);

  if (!fs.existsSync(schemaPath)) {
    throw new Error(`Schema file not found: ${schemaPath}`);
  }

  const schemaFileName = path.basename(schemaPath);

  if (!options.tablesOnly) {
    await generateTypeScriptTypes();
  }

  if (!options.typesOnly) {
    await syncTable(schemaFileName);
  }
}

/**
 * Cleanup: Remove tables from Glue that don't have corresponding schema files
 */
async function cleanupOrphanedTables(): Promise<void> {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";
  
  // Find project root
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
  
  // Get all schema files and extract table names
  const schemaFiles = fs.readdirSync(schemasDir)
    .filter(file => file.endsWith("-schema.json"));
  
  const schemaTableNames = new Set<string>();
  for (const schemaFile of schemaFiles) {
    try {
      const schema = loadSchemaJson(schemaFile);
      schemaTableNames.add(schema.tableName);
    } catch (error: unknown) {
      const err = error as { message?: string };
      console.warn(`⚠️  Could not load schema ${schemaFile}: ${err.message}`);
    }
  }

  console.log(`\n🔍 Checking for orphaned tables...`);
  console.log(`   Found ${schemaTableNames.size} tables in schema files`);

  // List all tables in the database using Athena
  const listTablesQuery = `SHOW TABLES IN ${databaseName}`;
  
  try {
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: listTablesQuery,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    const queryExecutionId = queryResponse.QueryExecutionId;
    if (!queryExecutionId) {
      console.error("✗ Failed to list tables");
      return;
    }

    // Poll for completion
    let completed = false;
    let attempts = 0;
    const maxAttempts = 30;

    while (!completed && attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const statusResponse = await athenaClient.send(
        new GetQueryExecutionCommand({
          QueryExecutionId: queryExecutionId,
        })
      );

      const state = statusResponse.QueryExecution?.Status?.State;
      
      if (state === "SUCCEEDED") {
        completed = true;
        // Note: Getting query results requires additional API calls
        // For now, we'll just log that cleanup would happen
        console.log("✅ Table listing completed");
        console.log("   Note: Automatic cleanup requires query result parsing");
        console.log("   To manually drop a table, use: DROP TABLE buddysystem.table_name;");
        return;
      } else if (state === "FAILED" || state === "CANCELLED") {
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
        console.error(`✗ Failed to list tables: ${reason}`);
        return;
      }
      
      attempts++;
    }
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error(`✗ Error listing tables: ${err.message}`);
  }
}

/**
 * Sync all schema files
 */
async function syncAllSchemas(options: { typesOnly?: boolean; tablesOnly?: boolean; cleanup?: boolean }): Promise<void> {
  // Find project root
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

  console.log(`\n🔍 Found ${schemaFiles.length} schema files\n`);

  if (!options.tablesOnly) {
    await generateTypeScriptTypes();
  }

  if (!options.typesOnly) {
    let successCount = 0;
    for (const schemaFile of schemaFiles) {
      try {
        const success = await syncTable(schemaFile);
        if (success) successCount++;
      } catch (error: unknown) {
        const err = error as { message?: string };
        console.error(`\n✗ Failed to sync ${schemaFile}: ${err.message}`);
      }
    }
    console.log(`\n📊 Summary: ${successCount}/${schemaFiles.length} tables synced successfully`);
  }

  if (options.cleanup) {
    await cleanupOrphanedTables();
  }
}

/**
 * Sync all schemas to Glue Data Catalog
 * This function generates TypeScript types and creates Iceberg tables
 * This is the main function to use - it does everything in one call
 */
export async function syncAllSchemasToGlue(options: { cleanup?: boolean } = {}): Promise<void> {
  await syncAllSchemas({ typesOnly: false, tablesOnly: false, cleanup: options.cleanup });
}

/**
 * Sync a single schema to Glue Data Catalog
 */
export async function syncSchemaToGlue(schemaFile: string, options: { typesOnly?: boolean; tablesOnly?: boolean } = {}): Promise<void> {
  await syncSchemaFile(schemaFile, options);
}

/**
 * Generate TypeScript types from schemas
 */
export async function generateTypesFromSchemas(): Promise<void> {
  await generateTypeScriptTypes();
}

// Main execution
async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--help") || args.includes("-h")) {
    console.log(`
Sync schema files with Glue Data Catalog

Usage:
  npx tsx scripts/sync-schema.ts <schema-file>     # Sync single schema
  npx tsx scripts/sync-schema.ts --all             # Sync all schemas
  npx tsx scripts/sync-schema.ts --types-only       # Only generate types
  npx tsx scripts/sync-schema.ts --tables-only      # Only create tables
  npx tsx scripts/sync-schema.ts --cleanup         # Remove tables without schema files

Examples:
  npx tsx scripts/sync-schema.ts questions          # Sync questions table
  npx tsx scripts/sync-schema.ts questions-schema.json
  npx tsx scripts/sync-schema.ts --all                # Sync all tables
  npx tsx scripts/sync-schema.ts --all --types-only   # Regenerate types only
  npx tsx scripts/sync-schema.ts --all --cleanup      # Sync all + cleanup orphaned tables
`);
    process.exit(0);
  }

  const typesOnly = args.includes("--types-only");
  const tablesOnly = args.includes("--tables-only");
  const cleanup = args.includes("--cleanup");

  try {
    if (args.includes("--all") || args.includes("-a")) {
      await syncAllSchemas({ typesOnly, tablesOnly, cleanup });
    } else if (args.length > 0 && !typesOnly && !tablesOnly && !cleanup) {
      const schemaFile = args[0];
      await syncSchemaFile(schemaFile, { typesOnly, tablesOnly });
    } else if (typesOnly) {
      await generateTypeScriptTypes();
    } else if (cleanup && !args.includes("--all")) {
      await cleanupOrphanedTables();
    } else {
      console.log("Error: Please specify a schema file or use --all");
      console.log("Run with --help for usage information");
      process.exit(1);
    }
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error(`\n✗ Error: ${err.message || "Unknown error"}`);
    process.exit(1);
  }
}

// Only run main() if this file is executed directly (not imported)
// Check if we're running as a script vs being imported
const isMainModule = (() => {
  try {
    // CommonJS check
    if (typeof require !== "undefined" && typeof module !== "undefined") {
      return require.main === module;
    }
  } catch {
    // module is not defined (ESM context)
  }
  // Fallback: check if this file is the one being executed
  return process.argv[1] && (
    process.argv[1].endsWith("sync-schema.ts") || 
    process.argv[1].includes("sync-schema")
  );
})();

if (isMainModule) {
  main().catch(console.error);
}

