import { GlueClient, GetTableCommand, ListTablesCommand } from "@aws-sdk/client-glue";

const glueClient = new GlueClient({ region: "us-east-1" });

/**
 * Check for existing Glue tables and generate Pulumi import commands
 * 
 * Usage:
 *   npx tsx scripts/import-existing-tables.ts
 */

async function checkExistingTables() {
  const databaseName = "buddysystem";
  
  console.log(`Checking for existing tables in database: ${databaseName}\n`);
  
  try {
    // List all tables in the database
    const response = await glueClient.send(
      new ListTablesCommand({ DatabaseName: databaseName })
    );
    
    if (!response.TableList || response.TableList.length === 0) {
      console.log("✓ No existing tables found. Tables will be created on deployment.");
      return;
    }
    
    console.log(`Found ${response.TableList.length} existing table(s):\n`);
    
    // Generate import commands for each table
    for (const table of response.TableList) {
      const tableName = table.Name || "";
      
      // Determine resource name based on table name
      // JSON tables end with _json, others are Iceberg/Parquet
      const isJsonTable = tableName.endsWith("_json");
      const baseTableName = isJsonTable ? tableName.replace("_json", "") : tableName;
      const resourceBaseName = baseTableName.replace(/[^a-zA-Z0-9]/g, "_");
      const formatSuffix = isJsonTable ? "Json" : "Iceberg";
      const resourceName = `${resourceBaseName}${formatSuffix}AthenaTable`;
      
      console.log(`Table: ${tableName}`);
      console.log(`  Resource name: ${resourceName}`);
      console.log(`  Import command:`);
      console.log(`    pulumi import aws:glue/catalogTable:CatalogTable ${resourceName} ${databaseName}:${tableName}`);
      console.log();
    }
    
    console.log("\nTo import all tables, run the commands above.");
    console.log("After importing, run 'npx sst deploy' to manage them with Pulumi.");
    
  } catch (error: any) {
    if (error.name === "EntityNotFoundException") {
      console.log(`✗ Database ${databaseName} does not exist.`);
      console.log("  Create it first using: npx tsx scripts/create-database.ts");
    } else {
      console.error(`✗ Error checking tables: ${error.message}`);
      throw error;
    }
  }
}

checkExistingTables().catch((err) => {
  console.error(err);
  process.exit(1);
});

