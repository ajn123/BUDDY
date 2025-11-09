
import { bucket } from "./storage";
import { createAthenaTable, createAthenaTables, createAllAthenaTables } from "./create-athena-table";

/**
 * Athena database with Iceberg tables and Glue Data Crawlers
 * 
 * Architecture:
 * - Raw Data: s3://bucket/raw/{table}/ → Glue Crawlers → {table}_raw tables (auto-schema detection)
 * - Processed Data: s3://bucket/processed/{table}/ → Iceberg tables (created via Athena DDL)
 * 
 * Features:
 * - ✅ Iceberg Tables: ACID transactions, schema evolution, time travel
 * - ✅ Glue Crawlers: Automatic schema detection from raw JSON data
 * - ✅ Schema Evolution: Crawlers detect new fields automatically
 * - ✅ Easy Table Creation: Just add a schema JSON file
 * 
 * Workflow:
 * 1. Deploy infrastructure: npx sst deploy
 * 2. Sync schemas: npm run sync-schemas (generates types + creates tables in Glue)
 * 3. Set up crawlers: See infra/crawlers.ts (create crawlers for raw data)
 * 4. Crawlers automatically detect schema changes in raw data
 * 5. ETL processes move data from raw tables to Iceberg tables
 * 
 * For CRUD operations:
 * - CREATE: INSERT INTO table VALUES (...) or write via Iceberg API
 * - READ: SELECT * FROM table WHERE ...
 * - UPDATE: UPDATE table SET ... WHERE ... (Iceberg supports updates)
 * - DELETE: DELETE FROM table WHERE ... (Iceberg supports deletes)
 * 
 * Schema Evolution:
 * - Raw data: Glue Crawlers automatically detect new fields
 * - Iceberg tables: Use Athena ALTER TABLE commands for schema evolution
 * - New columns can be added with nullable: true for backward compatibility
 */

// Create Glue Database for Athena (shared with Glue ETL jobs)
// This database is used by both Athena queries and Glue ETL jobs
export const athenaDatabase = new aws.glue.CatalogDatabase("AthenaDatabase", {
  name: "buddysystem",
  description: "Database for Athena queries and Glue ETL jobs - tables defined here",
  locationUri: bucket.name.apply(name => `s3://${name}/`),
  parameters: {
    // Metadata for the database
    "comment": "BUDDY system database for Athena and Glue",
  },
}, {
  // Ensure database is created before any operations that might query it
  protect: false,
  retainOnDelete: false,
  // Ensure bucket exists before creating database
  dependsOn: [bucket],
});

// Auto-create tables from all schema files
// This creates placeholder references for Iceberg tables
// Actual Iceberg tables are created via Athena DDL using the sync script
// 
// After deployment, run: npm run sync-schemas
// This will generate TypeScript types and create all Iceberg tables in Glue Data Catalog
// 
// Glue Data Crawlers can be set up to automatically detect schema changes in raw data
// Example: import { createTableCrawler } from "./crawlers";
//          const questionsCrawler = createTableCrawler("questions", athenaDatabase);
export const allTables = createAllAthenaTables(athenaDatabase);

// Example: Create crawlers for raw data (uncomment and customize as needed)
// import { createTableCrawler } from "./crawlers";
// export const questionsCrawler = createTableCrawler("questions", athenaDatabase);
// export const usersCrawler = createTableCrawler("users", athenaDatabase);

// Export specific tables for easy access
// export const usersTable = allTables.users?.iceberg;

// You can also create individual tables:
// export const questionsTable = createAthenaTable("questions-schema.json", athenaDatabase, { format: "iceberg" });
// export const answersTable = createAthenaTable("answers-schema.json", athenaDatabase, { format: "iceberg" });

