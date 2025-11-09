import { Resource } from "sst";
import { Handler } from "aws-lambda";
import { S3Event } from "aws-lambda";
// Universal ETL job disabled - commenting out Glue imports
// import { GlueClient, StartJobRunCommand } from "@aws-sdk/client-glue";
import { aws } from "sst/auth";

// const glueClient = new GlueClient(
//   {
//     region: "us-east-1",
//   }
// );

export const handler: Handler<S3Event> = async (event) => {
  console.log("Processing S3 event:", JSON.stringify(event, null, 2));

  const bucketName = Resource.BUDDYBucket.name;
  const glueDatabase = process.env.GLUE_DATABASE || "buddysystem";

  // Separate files by type (questions vs users)
  const questionFiles = event.Records.filter((record) => {
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    return key.startsWith("raw/") && !key.startsWith("raw/users/");
  });

  const userFiles = event.Records.filter((record) => {
    const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    return key.startsWith("raw/users/");
  });

  // Universal ETL job disabled - commenting out Glue job triggering
  // const jobsToRun: Array<{ jobName: string; table: string }> = [];

  // // Determine which jobs to run
  // if (questionFiles.length > 0) {
  //   // Note: raw-to-iceberg job has been removed
  //   // Use universal-etl job instead for processing questions
  //   jobsToRun.push({
  //     jobName: process.env.GLUE_JOB_NAME || "universal-etl",
  //     table: process.env.GLUE_TABLE || "questions",
  //   });
  //   console.log(`Found ${questionFiles.length} question files to process`);
  // }

  // if (userFiles.length > 0) {
  //   jobsToRun.push({
  //     jobName: process.env.GLUE_JOB_NAME || "universal-etl",
  //     table: "users",
  //   });
  //   console.log(`Found ${userFiles.length} user files to process`);
  // }

  // if (jobsToRun.length === 0) {
  //   console.log("No files in raw/ folder to process");
  //   return {
  //     statusCode: 200,
  //     body: "No files to process",
  //   };
  // }

  // // Run all necessary jobs
  // const results = await Promise.allSettled(
  //   jobsToRun.map(async ({ jobName, table }) => {
  //     try {
  //       console.log(`Starting Glue job: ${jobName} for table: ${table}`);

  //       const command = new StartJobRunCommand({
  //         JobName: jobName,
  //         Arguments: {
  //           "--S3_BUCKET": bucketName,
  //           "--GLUE_DATABASE": glueDatabase,
  //           "--GLUE_TABLE": table,
  //         },
  //       });

  //       const response = await glueClient.send(command);
  //       console.log(`Glue job ${jobName} started successfully. Job run ID: ${response.JobRunId}`);

  //       return {
  //         jobName,
  //         table,
  //         jobRunId: response.JobRunId,
  //       };
  //     } catch (error: any) {
  //       console.error(`✗ Error starting Glue job ${jobName}:`, error);
  //       console.error("  Error name:", error.name);
  //       console.error("  Error message:", error.message);
  //       throw { jobName, table, error: error.message };
  //     }
  //   })
  // );

  // // Check results
  // const successful = results.filter((r) => r.status === "fulfilled");
  // const failed = results.filter((r) => r.status === "rejected");

  // if (failed.length > 0) {
  //   console.error("Some Glue jobs failed:", failed);
  // }

  // return {
  //   statusCode: failed.length === 0 ? 200 : 207, // 207 = Multi-Status
  //   body: JSON.stringify({
  //     message: "Glue jobs processed",
  //     successful: successful.map((r) => (r as PromiseFulfilledResult<any>).value),
  //     failed: failed.map((r) => (r as PromiseRejectedResult).reason),
  //   }),
  // };

  // Universal ETL job disabled - just log that files were uploaded
  console.log(`Files uploaded to raw/: ${questionFiles.length} question files, ${userFiles.length} user files`);
  console.log("Note: Universal ETL job is disabled. Process files manually or via Athena CTAS.");

  return {
    statusCode: 200,
    body: JSON.stringify({
      message: "Files uploaded to raw/ (Glue job disabled)",
      questionFiles: questionFiles.length,
      userFiles: userFiles.length,
    }),
  };
};
