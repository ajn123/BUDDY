import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";

const athenaClient = new AthenaClient({ region: "us-east-1" });

/**
 * Convert JSON files to Parquet using Athena CTAS
 * 
 * Usage:
 *   npx tsx scripts/convert-json-to-parquet.ts --year=2024 --month=11 --day=8
 */

async function convertJsonToParquet(year?: number, month?: number, day?: number) {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";

  // Build WHERE clause for partition filter
  let whereClause = "";
  if (year && month && day) {
    whereClause = `WHERE year = ${year} AND month = ${month} AND day = ${day}`;
  } else if (year && month) {
    whereClause = `WHERE year = ${year} AND month = ${month}`;
  } else if (year) {
    whereClause = `WHERE year = ${year}`;
  }

  const query = `
    INSERT INTO ${databaseName}.users
    SELECT 
      user_id,
      email,
      username,
      user_status,
      CAST(created_at AS timestamp) as created_at,
      CAST(CASE WHEN last_login_at = '' THEN NULL ELSE last_login_at END AS timestamp) as last_login_at,
      user_attributes.name as name,
      year,
      month,
      day
    FROM ${databaseName}.users_json
    ${whereClause}
  `;

  console.log("Converting JSON to Parquet...");
  console.log(`Query: ${query}\n`);

  try {
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: query,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    console.log(`✓ Query started: ${queryResponse.QueryExecutionId}`);
    console.log("Waiting for completion...");

    // Poll for completion
    let completed = false;
    let attempts = 0;
    while (!completed && attempts < 60) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const statusResponse = await athenaClient.send(
        new GetQueryExecutionCommand({
          QueryExecutionId: queryResponse.QueryExecutionId,
        })
      );

      const state = statusResponse.QueryExecution?.Status?.State;
      if (state === "SUCCEEDED") {
        console.log("✓ Conversion completed successfully!");
        console.log(`Parquet files written to: s3://${bucketName}/processed/users/`);
        completed = true;
      } else if (state === "FAILED" || state === "CANCELLED") {
        console.log(`✗ Query ${state.toLowerCase()}`);
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason;
        if (reason) console.log(`  Reason: ${reason}`);
        completed = true;
      }
      attempts++;
    }

    if (!completed) {
      console.log("⚠ Query is still running. Check Athena console for results.");
    }

  } catch (error: any) {
    console.error(`✗ Error: ${error.message}`);
  }
}

// Parse command line arguments
const args = process.argv.slice(2);
const year = args.find(arg => arg.startsWith("--year="))?.split("=")[1];
const month = args.find(arg => arg.startsWith("--month="))?.split("=")[1];
const day = args.find(arg => arg.startsWith("--day="))?.split("=")[1];

convertJsonToParquet(
  year ? parseInt(year) : undefined,
  month ? parseInt(month) : undefined,
  day ? parseInt(day) : undefined
).catch(console.error);

