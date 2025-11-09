import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";
import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";
import { createHash } from "crypto";

const athenaClient = new AthenaClient({ region: process.env.AWS_REGION || "us-east-1" });
const cognitoClient = new CognitoIdentityProviderClient({});

/**
 * Escape SQL string values to prevent SQL injection
 * Replaces single quotes with two single quotes (SQL standard escaping)
 */
function escapeSqlString(value: string): string {
  return value.replace(/'/g, "''").replace(/\n/g, " ").replace(/\r/g, "");
}

export async function POST(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const accessToken = authHeader.replace("Bearer ", "");
    const body = await request.json();

    // Get user info from Cognito (verify token is valid)
    try {
      await cognitoClient.send(
        new GetUserCommand({ AccessToken: accessToken })
      );
    } catch (error: unknown) {
      const err = error as { name?: string; message?: string };
      if (
        err.name === "NotAuthorizedException" ||
        err.message?.includes("expired") ||
        err.message?.includes("Invalid Access Token")
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Token expired",
            code: "TOKEN_EXPIRED",
            message: "Your session has expired. Please log in again.",
          },
          { status: 401 }
        );
      }
      throw error;
    }

    // Extract question data from request body
    const {
      question,
      answer,
      question_id,
      source_file,
    } = body;

    if (!question) {
      return NextResponse.json(
        { success: false, error: "Question text is required" },
        { status: 400 }
      );
    }

    const bucketName = Resource.BUDDYBucket.name;
    const databaseName = "buddysystem";
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();

    // Generate question ID from question text (SHA256 hash, first 16 chars)
    const questionId = createHash("sha256")
      .update(question.toLowerCase().trim())
      .digest("hex")
      .substring(0, 16);

    // Format timestamp for Athena (YYYY-MM-DD HH:MM:SS.fff)
    // Athena TIMESTAMP literal format: TIMESTAMP 'YYYY-MM-DD HH:MM:SS.fff'
    const formatTimestamp = (date: Date): string => {
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");
      const hours = String(date.getHours()).padStart(2, "0");
      const minutes = String(date.getMinutes()).padStart(2, "0");
      const seconds = String(date.getSeconds()).padStart(2, "0");
      const milliseconds = String(date.getMilliseconds()).padStart(3, "0");
      return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
    };

    const timestampStr = formatTimestamp(now);

    // Build INSERT query for Iceberg table
    // Iceberg tables support INSERT INTO with VALUES
    // Note: Column order and types must match the table schema
    const insertQuery = `INSERT INTO ${databaseName}.questions (id, question_id, question, answer, source_file, created_at, processed_at, processed_by, status, year, month, day) VALUES ('${questionId}', ${question_id ? `'${escapeSqlString(question_id)}'` : "NULL"}, '${escapeSqlString(question)}', ${answer ? `'${escapeSqlString(answer)}'` : "NULL"}, ${source_file ? `'${escapeSqlString(source_file)}'` : "NULL"}, TIMESTAMP '${timestampStr}', TIMESTAMP '${timestampStr}', 'api-insert', 'inserted', ${year}, ${month}, ${day})`;

    console.log("Executing INSERT query:", insertQuery);
    console.log("Query length:", insertQuery.length);

    // Execute the INSERT query
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: insertQuery,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    const queryExecutionId = queryResponse.QueryExecutionId;
    if (!queryExecutionId) {
      return NextResponse.json(
        { success: false, error: "Failed to start query execution" },
        { status: 500 }
      );
    }

    // Poll for query completion
    let completed = false;
    let attempts = 0;
    const maxAttempts = 30; // 60 seconds max wait time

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
        return NextResponse.json({
          success: true,
          message: "Question inserted successfully",
          questionId,
          queryExecutionId,
        });
      } else if (state === "FAILED" || state === "CANCELLED") {
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
        const queryExecution = statusResponse.QueryExecution;
        const errorDetails = {
          state: state,
          reason: reason,
          queryExecutionId: queryExecutionId,
          statistics: queryExecution?.Statistics,
          status: queryExecution?.Status,
          query: insertQuery.substring(0, 200) + "...", // First 200 chars of query for debugging
        };
        
        console.error("Query failed:", JSON.stringify(errorDetails, null, 2));
        console.error("Full query:", insertQuery);
        
        return NextResponse.json(
          {
            success: false,
            error: `Query ${state.toLowerCase()}`,
            message: reason,
            queryExecutionId,
            details: errorDetails,
          },
          { status: 500 }
        );
      }
      
      attempts++;
    }

    // Query is still running
    return NextResponse.json({
      success: true,
      message: "Query is still running. Check Athena console for results.",
      queryExecutionId,
      status: "RUNNING",
    });

  } catch (error: unknown) {
    const err = error as { code?: string; name?: string; message?: string };
    console.error("Error inserting question:", err);
    
    if (err.code === "ExpiredToken" || err.name === "ExpiredTokenException") {
      return NextResponse.json(
        {
          success: false,
          error: "Service temporarily unavailable",
          message: "Please try again in a moment.",
          code: "SERVICE_ERROR",
        },
        { status: 503 }
      );
    }
    
    const errorMessage = err.message || "Failed to insert question";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

