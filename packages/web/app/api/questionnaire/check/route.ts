import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { createHash } from "crypto";

const cognitoClient = new CognitoIdentityProviderClient({});
const s3Client = new S3Client({});

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const accessToken = authHeader.replace("Bearer ", "");

    // Get user info from Cognito
    const getUserResponse = await cognitoClient.send(
      new GetUserCommand({ AccessToken: accessToken })
    );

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

    // Check if user has completed questionnaire
    const bucketName = Resource.BUDDYBucket.name;
    const prefix = "raw/questionnaire/";

    const listResponse = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
      })
    );

    let hasQuestionnaire = false;
    if (listResponse.Contents) {
      for (const object of listResponse.Contents) {
        if (object.Key && object.Key.includes(userId)) {
          hasQuestionnaire = true;
          break;
        }
      }
    }

    return NextResponse.json({
      success: true,
      hasQuestionnaire,
    });
  } catch (error: unknown) {
    console.error("Check questionnaire error:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to check questionnaire";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

