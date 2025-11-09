import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createHash } from "crypto";

const cognitoClient = new CognitoIdentityProviderClient({});
const s3Client = new S3Client({});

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
    const { responses } = await request.json();

    if (!responses || Object.keys(responses).length === 0) {
      return NextResponse.json(
        { success: false, error: "Responses are required" },
        { status: 400 }
      );
    }

    // Get user info from Cognito
    let getUserResponse;
    try {
      getUserResponse = await cognitoClient.send(
        new GetUserCommand({ AccessToken: accessToken })
      );
    } catch (error: any) {
      // Handle token expiration
      if (
        error.name === "NotAuthorizedException" ||
        error.message?.includes("expired") ||
        error.message?.includes("Invalid Access Token")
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
      // Re-throw other errors
      throw error;
    }

    const email = getUserResponse.UserAttributes?.find(
      (attr) => attr.Name === "email"
    )?.Value;

    if (!email) {
      return NextResponse.json(
        { success: false, error: "Email not found" },
        { status: 400 }
      );
    }

    // Create user ID from email hash
    const userId = createHash("sha256")
      .update(email.toLowerCase())
      .digest("hex")
      .substring(0, 16);

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    // Create questionnaire response data
    const questionnaireData = {
      user_id: userId,
      email: email.toLowerCase(),
      responses: JSON.stringify(responses),
      completed_at: now.toISOString(),
      year,
      month: parseInt(month),
      day: parseInt(day),
    };

    // Write to raw/ bucket for processing
    const bucketName = Resource.BUDDYBucket.name;
    const key = `raw/questionnaire/${year}/${month}/${day}/${userId}_${now.getTime()}.json`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: JSON.stringify(questionnaireData, null, 2),
        ContentType: "application/json",
      })
    );

    // Trigger matching process (async)
    // The matching Lambda will be triggered by S3 event or can be called directly
    try {
      const matchingFunctionUrl = Resource.MatchingFunction?.url;
      if (matchingFunctionUrl) {
        // Trigger matching asynchronously (don't wait for response)
        fetch(matchingFunctionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            userId,
            user_id: userId,
          }),
        }).catch((err) => {
          console.error("Failed to trigger matching:", err);
          // Don't fail the request if matching trigger fails
        });
      }
    } catch (error) {
      console.error("Error triggering matching:", error);
      // Don't fail the request if matching trigger fails
    }

    return NextResponse.json({
      success: true,
      message: "Questionnaire submitted successfully",
      userId,
    });
  } catch (error: any) {
    console.error("Questionnaire submit error:", error);
    
    // Handle AWS credential expiration
    if (error.code === "ExpiredToken" || error.name === "ExpiredTokenException") {
      console.error("AWS credentials expired - this is a server-side issue");
      return NextResponse.json(
        {
          success: false,
          error: "Service temporarily unavailable",
          message: "Please try again in a moment. If the problem persists, contact support.",
          code: "SERVICE_ERROR",
        },
        { status: 503 } // Service Unavailable
      );
    }
    
    // Handle Cognito token expiration (already handled above, but catch here too)
    if (
      error.name === "NotAuthorizedException" ||
      error.message?.includes("expired") ||
      error.message?.includes("Invalid Access Token")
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
    
    const errorMessage = error instanceof Error ? error.message : "Failed to submit questionnaire";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

