import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";
import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";

const athenaClient = new AthenaClient({ region: process.env.AWS_REGION || "us-east-1" });
const cognitoClient = new CognitoIdentityProviderClient({});

export async function DELETE(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const accessToken = authHeader.replace("Bearer ", "");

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

    const bucketName = Resource.BUDDYBucket.name;
    const databaseName = "buddysystem";

    // Build DELETE query for Iceberg table
    // Iceberg tables support DELETE FROM without WHERE (deletes all rows)
    const deleteQuery = `DELETE FROM ${databaseName}.questions`;

    console.log("Executing DELETE query:", deleteQuery);

    // Execute the DELETE query
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: deleteQuery,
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
          message: "All questions deleted successfully",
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
        };
        
        console.error("Query failed:", JSON.stringify(errorDetails, null, 2));
        console.error("Full query:", deleteQuery);
        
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
    console.error("Error deleting questions:", err);
    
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
    
    const errorMessage = err.message || "Failed to delete questions";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

