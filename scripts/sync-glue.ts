import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { GlueClient, UpdateJobCommand, GetJobCommand } from "@aws-sdk/client-glue";
import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const s3Client = new S3Client({});
const glueClient = new GlueClient({});

async function getBucketName(): Promise<string> {
  // Try to get from SST resources first
  try {
    const { Resource } = await import("sst");
    return Resource.BUDDYBucket.name;
  } catch {
    // Fall back to environment variables
    return process.env.S3_BUCKET || process.env.BUDDY_BUCKET || "";
  }
}

async function syncGlueJob() {
  const bucketName = await getBucketName();
  const glueJobName = process.env.GLUE_JOB_NAME || "universal-etl";
  // Default path: from scripts/ directory, go up to project root, then to glue/
  // __dirname is scripts/ when running from packages/scripts, so go up 2 levels
  const scriptPath = process.env.GLUE_SCRIPT_PATH || path.join(__dirname, "../glue/universal-etl.py");

  if (!bucketName) {
    console.error("Error: Could not determine S3 bucket name.");
    console.error("Please set S3_BUCKET environment variable or ensure SST resources are available.");
    console.error("\nUsage:");
    console.error("  S3_BUCKET=your-bucket-name npm run sync:glue");
    console.error("  or run from SST shell: sst shell");
    process.exit(1);
  }

  // Read the local script
  console.log(`Reading local script from: ${scriptPath}`);
  if (!fs.existsSync(scriptPath)) {
    console.error(`Error: Script file not found at ${scriptPath}`);
    process.exit(1);
  }

  const scriptContent = fs.readFileSync(scriptPath, "utf-8");
  // Extract the filename from the script path to determine S3 key
  const scriptFileName = path.basename(scriptPath);
  const s3Key = `glue/${scriptFileName}`;

  // Upload script to S3
  console.log(`Uploading script to s3://${bucketName}/${s3Key}`);
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: s3Key,
      Body: scriptContent,
      ContentType: "text/x-python",
    })
  );
  console.log("✓ Script uploaded successfully");

  // Update Glue job to point to the script
  try {
    console.log(`Updating Glue job: ${glueJobName}`);
    
    // Get current job configuration
    const getJobResponse = await glueClient.send(
      new GetJobCommand({ JobName: glueJobName })
    );

    if (!getJobResponse.Job) {
      console.error(`Error: Glue job '${glueJobName}' not found`);
      process.exit(1);
    }

    const job = getJobResponse.Job;

    // Update the job with the new script location
    await glueClient.send(
      new UpdateJobCommand({
        JobName: glueJobName,
        JobUpdate: {
          Command: {
            Name: job.Command?.Name || "glueetl",
            ScriptLocation: `s3://${bucketName}/${s3Key}`,
            PythonVersion: job.Command?.PythonVersion || "3",
          },
          // Preserve other settings
          Role: job.Role,
          DefaultArguments: job.DefaultArguments,
          GlueVersion: job.GlueVersion,
          NumberOfWorkers: job.NumberOfWorkers,
          WorkerType: job.WorkerType,
          Timeout: job.Timeout,
        },
      })
    );
    console.log("✓ Glue job updated successfully");
  } catch (error: any) {
    if (error.name === "EntityNotFoundException") {
      console.warn(`Warning: Glue job '${glueJobName}' not found. Skipping job update.`);
      console.warn("Please create the job in AWS Console or deploy via infrastructure.");
    } else {
      console.error("Error updating Glue job:", error);
      throw error;
    }
  }

  console.log("\n✓ Sync complete!");
}

syncGlueJob().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});

