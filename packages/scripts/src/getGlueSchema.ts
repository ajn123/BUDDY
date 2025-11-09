import { GlueClient, GetTableCommand } from "@aws-sdk/client-glue";

async function main() {
  const databaseName = process.env.GLUE_DATABASE || "buddysystem";
  const tableName = process.env.GLUE_TABLE || "questions";

  const glue = new GlueClient({});

  const resp = await glue.send(
    new GetTableCommand({
      DatabaseName: databaseName,
      Name: tableName,
    })
  );

  if (!resp.Table || !resp.Table.StorageDescriptor) {
    console.error("Table not found or missing storage descriptor");
    process.exit(1);
  }

  const cols = resp.Table.StorageDescriptor.Columns || [];
  const partitions = resp.Table.PartitionKeys || [];

  console.log(`Glue Table Schema: ${databaseName}.${tableName}`);
  console.log("Columns:");
  for (const c of cols) {
    console.log(`- ${c.Name}: ${c.Type}${c.Comment ? ` -- ${c.Comment}` : ""}`);
  }
  if (partitions.length) {
    console.log("Partition Keys:");
    for (const p of partitions) {
      console.log(`- ${p.Name}: ${p.Type}${p.Comment ? ` -- ${p.Comment}` : ""}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
