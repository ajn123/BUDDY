import { CognitoIdentityProviderClient, GetUserCommand } from "@aws-sdk/client-cognito-identity-provider";
import { NextResponse } from "next/server";

const cognitoClient = new CognitoIdentityProviderClient({});

/**
 * Verify and extract access token from request headers
 */
export function getAccessToken(authHeader: string | null): string | null {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.replace("Bearer ", "");
}

/**
 * Verify Cognito access token
 * Returns null if valid, or an error response if invalid
 */
export async function verifyAccessToken(accessToken: string): Promise<NextResponse | null> {
  try {
    await cognitoClient.send(
      new GetUserCommand({ AccessToken: accessToken })
    );
    return null; // Token is valid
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
    throw error; // Re-throw unexpected errors
  }
}

