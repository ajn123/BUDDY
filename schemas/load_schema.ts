/**
 * Helper module to load schema definitions from JSON files.
 * Used by infrastructure code to get table schemas.
 */
import * as fs from "fs";
import * as path from "path";

export interface SchemaColumn {
  name: string;
  type: string;
  nullable: boolean;
  comment: string;
}

export interface PartitionKey {
  name: string;
  type: string;
  comment: string;
}

export interface TableProperties {
  classification?: string;
  compressionType?: string;
  [key: string]: any;
}

export interface SchemaDefinition {
  tableName: string;
  databaseName: string;
  description: string;
  columns: SchemaColumn[];
  partitionKeys: PartitionKey[];
  tableProperties: TableProperties;
}

/**
 * Get the absolute path to a schema file.
 * Resolves from the project root to work in both development and SST build contexts.
 * Uses the same pattern as infra files: resolve relative to project root.
 */
export function getSchemaFilePath(schemaName: string = "questions-schema.json"): string {
  // Always resolve from project root, not from __dirname (which may be in .sst/platform/)
  // Find project root by walking up from current location looking for package.json
  let projectRoot: string | null = null;
  let current = __dirname || process.cwd();
  const root = path.parse(current).root;
  
  // Walk up directory tree to find project root (where package.json exists)
  while (current !== root) {
    const packageJsonPath = path.join(current, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      projectRoot = current;
      break;
    }
    current = path.dirname(current);
  }
  
  // If we found project root, use it to resolve schemas directory
  if (projectRoot) {
    const schemaPath = path.join(projectRoot, 'schemas', schemaName);
    if (fs.existsSync(schemaPath)) {
      return schemaPath;
    }
  }
  
  // Fallback: try from process.cwd() (should be project root when SST runs)
  const cwdPath = path.join(process.cwd(), 'schemas', schemaName);
  if (fs.existsSync(cwdPath)) {
    return cwdPath;
  }
  
  // Last resort: throw error with helpful message
  throw new Error(
    `Could not find schema file "${schemaName}" in schemas directory. ` +
    `Project root: ${projectRoot || 'not found'}, ` +
    `Current dir: ${__dirname || 'unknown'}, ` +
    `CWD: ${process.cwd()}`
  );
}

/**
 * Load a schema JSON file and return as an object.
 */
export function loadSchemaJson(schemaName: string = "questions-schema.json"): SchemaDefinition {
  const schemaPath = getSchemaFilePath(schemaName);
  const schemaContent = fs.readFileSync(schemaPath, "utf-8");
  return JSON.parse(schemaContent) as SchemaDefinition;
}

/**
 * Get Glue column definitions from schema JSON.
 */
export function getGlueColumns(schemaName: string = "questions-schema.json"): Array<{
  name: string;
  type: string;
  comment: string;
}> {
  const schema = loadSchemaJson(schemaName);
  return schema.columns.map((col) => ({
    name: col.name,
    type: col.type,
    comment: col.comment,
  }));
}

/**
 * Get Glue partition keys from schema JSON.
 */
export function getGluePartitionKeys(schemaName: string = "questions-schema.json"): Array<{
  name: string;
  type: string;
  comment: string;
}> {
  const schema = loadSchemaJson(schemaName);
  return schema.partitionKeys.map((pk) => ({
    name: pk.name,
    type: pk.type,
    comment: pk.comment,
  }));
}

/**
 * Get table metadata from schema JSON.
 */
export function getTableInfo(schemaName: string = "questions-schema.json"): {
  tableName: string;
  databaseName: string;
  description: string;
  partitionKeys: PartitionKey[];
  tableProperties: TableProperties;
} {
  const schema = loadSchemaJson(schemaName);
  return {
    tableName: schema.tableName,
    databaseName: schema.databaseName,
    description: schema.description,
    partitionKeys: schema.partitionKeys,
    tableProperties: schema.tableProperties,
  };
}

