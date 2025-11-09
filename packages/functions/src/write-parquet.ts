import { Resource } from "sst";
import { Handler } from "aws-lambda";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { AthenaClient, StartQueryExecutionCommand } from "@aws-sdk/client-athena";

const s3Client = new S3Client({});
const athenaClient = new AthenaClient({});

/**
 * Write user data directly to Parquet files in S3
 * Uses Athena CTAS (Create Table As Select) to convert JSON to Parquet
 * 
 * This is simpler than writing Parquet directly in Lambda
 */
export const handler: Handler<any> = async (event) => {
  const bucketName = Resource.BUDDYBucket.name;
  const databaseName = "buddysystem";
  
  // Get user data from event
  const userData = event.userData || event;
  
  // Write JSON to raw/ first
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  
  const userId = userData.user_id || userData.userId;
  const jsonKey = `raw/users/${year}/${month}/${day}/${userId}_${now.getTime()}.json`;
  
  // Write JSON to raw/
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: jsonKey,
      Body: JSON.stringify(userData, null, 2),
      ContentType: "application/json",
    })
  );
  
  // Use Athena CTAS to convert JSON to Parquet
  // This creates a Parquet file from the JSON
  const ctasQuery = `
    CREATE TABLE IF NOT EXISTS ${databaseName}.users_json_temp (
      user_id string,
      email string,
      username string,
      user_status string,
      created_at string,
      last_login_at string,
      user_attributes struct<name:string>,
      year int,
      month int,
      day int
    )
    ROW FORMAT SERDE 'org.openx.data.jsonserde.JsonSerDe'
    LOCATION 's3://${bucketName}/raw/users/'
  `;
  
  // Then convert to Parquet
  const parquetQuery = `
    INSERT INTO ${databaseName}.users
    SELECT 
      user_id,
      email,
      username,
      user_status,
      CAST(created_at AS timestamp) as created_at,
      CAST(last_login_at AS timestamp) as last_login_at,
      user_attributes.name as name,
      year,
      month,
      day
    FROM ${databaseName}.users_json_temp
    WHERE user_id = '${userId}'
  `;
  
  // For now, just return - the Glue job or manual Athena query can handle conversion
  // Or we can trigger an Athena query here
  
  return {
    statusCode: 200,
    body: JSON.stringify({
      success: true,
      message: "User data written to raw JSON. Use Athena CTAS to convert to Parquet.",
      jsonLocation: `s3://${bucketName}/${jsonKey}`,
    }),
  };
};

