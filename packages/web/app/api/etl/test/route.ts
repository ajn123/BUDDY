import { NextRequest, NextResponse } from "next/server";
// import { Resource } from "sst";
// import { GlueClient, StartJobRunCommand } from "@aws-sdk/client-glue";

// const glueClient = new GlueClient({ region: process.env.AWS_REGION || "us-east-1" });

// Universal ETL job disabled - commenting out the entire route
export async function POST(request: NextRequest) {
  // Universal ETL job disabled
  return NextResponse.json(
    {
      error: "Glue job disabled",
      message: "The universal ETL job has been disabled. Use Athena CTAS queries instead.",
    },
    { status: 503 }
  );

  // try {
  //   const body = await request.json();
  //   const { tableName, jobName = "universal-etl" } = body;

  //   if (!tableName) {
  //     return NextResponse.json(
  //       { error: "tableName is required" },
  //       { status: 400 }
  //     );
  //   }

  //   // Get bucket name from SST Resource
  //   const bucketName = Resource.BUDDYBucket.name;
  //   const database = process.env.GLUE_DATABASE || "buddysystem";

  //   if (!bucketName) {
  //     return NextResponse.json(
  //       { error: "Bucket name not available from SST Resource" },
  //       { status: 500 }
  //     );
  //   }

  //   console.log(`Starting Glue job: ${jobName} for table: ${tableName}`);

  //   const command = new StartJobRunCommand({
  //     JobName: jobName,
  //     Arguments: {
  //       "--S3_BUCKET": bucketName,
  //       "--GLUE_DATABASE": database,
  //       "--GLUE_TABLE": tableName,
  //     },
  //   });

  //   const response = await glueClient.send(command);

  //   return NextResponse.json({
  //     success: true,
  //     message: `Glue job started successfully`,
  //     jobRunId: response.JobRunId,
  //     tableName,
  //   });
  // } catch (error: any) {
  //   console.error("Error starting Glue job:", error);
    
  //   // Handle AWS credential expiration
  //   if (error.code === "ExpiredToken" || error.name === "ExpiredTokenException") {
  //     console.error("AWS credentials expired - this is a server-side issue");
  //     return NextResponse.json(
  //       {
  //         error: "Service temporarily unavailable",
  //         message: "AWS credentials expired. Please try again in a moment.",
  //         code: "SERVICE_ERROR",
  //       },
  //       { status: 503 }
  //     );
  //   }
    
  //   return NextResponse.json(
  //     {
  //       error: "Failed to start Glue job",
  //       message: error.message || "Unknown error",
  //     },
  //     { status: 500 }
  //   );
  // }
}

