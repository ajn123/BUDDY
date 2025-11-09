import { Resource } from "sst";
import { AthenaClient, StartQueryExecutionCommand, GetQueryExecutionCommand } from "@aws-sdk/client-athena";
import type { QueryExecutionState } from "@aws-sdk/client-athena";

const athenaClient = new AthenaClient({ region: process.env.AWS_REGION || "us-east-1" });

export interface QueryResult {
  success: boolean;
  queryExecutionId?: string;
  message?: string;
  error?: string;
  details?: unknown;
  status?: QueryExecutionState;
}

/**
 * Execute an Athena query and wait for completion
 */
export async function executeQuery(
  queryString: string,
  options: {
    maxWaitTime?: number; // in seconds
    pollInterval?: number; // in milliseconds
  } = {}
): Promise<QueryResult> {
  const maxWaitTime = options.maxWaitTime || 60;
  const pollInterval = options.pollInterval || 2000;
  const maxAttempts = Math.ceil((maxWaitTime * 1000) / pollInterval);

  const bucketName = Resource.BUDDYBucket.name;

  try {
    // Start query execution
    const queryResponse = await athenaClient.send(
      new StartQueryExecutionCommand({
        QueryString: queryString,
        ResultConfiguration: {
          OutputLocation: `s3://${bucketName}/athena-results/`,
        },
        WorkGroup: "primary",
      })
    );

    const queryExecutionId = queryResponse.QueryExecutionId;
    if (!queryExecutionId) {
      return {
        success: false,
        error: "Failed to start query execution",
      };
    }

    console.log(`Query started: ${queryExecutionId}`);
    console.log(`Query: ${queryString.substring(0, 200)}...`);

    // Poll for completion
    let completed = false;
    let attempts = 0;

    while (!completed && attempts < maxAttempts) {
      await new Promise(resolve => setTimeout(resolve, pollInterval));
      
      const statusResponse = await athenaClient.send(
        new GetQueryExecutionCommand({
          QueryExecutionId: queryExecutionId,
        })
      );

      const state = statusResponse.QueryExecution?.Status?.State;
      
      if (state === "SUCCEEDED") {
        return {
          success: true,
          queryExecutionId,
          message: "Query executed successfully",
        };
      } else if (state === "FAILED" || state === "CANCELLED") {
        const reason = statusResponse.QueryExecution?.Status?.StateChangeReason || "Unknown error";
        const queryExecution = statusResponse.QueryExecution;
        const errorDetails = {
          state: state,
          reason: reason,
          queryExecutionId: queryExecutionId,
          statistics: queryExecution?.Statistics,
          status: queryExecution?.Status,
          query: queryString.substring(0, 200) + "...",
        };
        
        console.error("Query failed:", JSON.stringify(errorDetails, null, 2));
        console.error("Full query:", queryString);
        
        return {
          success: false,
          error: `Query ${state.toLowerCase()}`,
          message: reason,
          queryExecutionId,
          details: errorDetails,
        };
      }
      
      attempts++;
    }

    // Query is still running
    return {
      success: true,
      queryExecutionId,
      message: "Query is still running. Check Athena console for results.",
      status: "RUNNING",
    };

  } catch (error: unknown) {
    const err = error as { code?: string; name?: string; message?: string };
    console.error("Error executing query:", err);
    
    if (err.code === "ExpiredToken" || err.name === "ExpiredTokenException") {
      return {
        success: false,
        error: "Service temporarily unavailable",
        message: "Please try again in a moment.",
        details: { code: "SERVICE_ERROR" },
      };
    }
    
    return {
      success: false,
      error: err.message || "Failed to execute query",
      details: err,
    };
  }
}

