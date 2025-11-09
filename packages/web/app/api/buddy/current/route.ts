import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";
import { S3Client, ListObjectsV2Command, GetObjectCommand } from "@aws-sdk/client-s3";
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

    // Find active match for this user
    const bucketName = Resource.BUDDYBucket.name;
    const prefix = "raw/matches/";
    const now = new Date();

    const listResponse = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
      })
    );

    if (listResponse.Contents) {
      // Sort by most recent first
      const sortedObjects = listResponse.Contents.sort(
        (a, b) => (b.LastModified?.getTime() || 0) - (a.LastModified?.getTime() || 0)
      );

      for (const object of sortedObjects) {
        if (!object.Key) continue;

        try {
          const getResponse = await s3Client.send(
            new GetObjectCommand({
              Bucket: bucketName,
              Key: object.Key,
            })
          );

          const body = await getResponse.Body?.transformToString();
          if (!body) continue;

          const match = JSON.parse(body);
          const weekEnd = new Date(match.week_end);

          // Check if this match is for the current user and is still active
          if (
            (match.user1_id === userId || match.user2_id === userId) &&
            match.status === "active" &&
            weekEnd > now
          ) {
            return NextResponse.json({
              success: true,
              match,
            });
          }
        } catch (error) {
          console.error(`Error reading match ${object.Key}:`, error);
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: "No active match found. We're working on finding you a buddy!",
    });
  } catch (error: unknown) {
    console.error("Get current match error:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to get current match";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

