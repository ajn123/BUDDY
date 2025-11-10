import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";

/**
 * Refresh access and ID tokens using a refresh token
 * This enables infinite sessions (refresh tokens last up to 10 years)
 * Delegates to the auth Lambda function to handle the refresh
 */
export async function POST(request: NextRequest) {
  try {
    const { refreshToken } = await request.json();

    if (!refreshToken) {
      return NextResponse.json(
        { success: false, error: "refreshToken is required" },
        { status: 400 }
      );
    }

    // Call the auth Lambda function via HTTP (faster than Lambda invoke)
    const authFunctionUrl = Resource.AuthFunction.url;
    
    if (!authFunctionUrl) {
      return NextResponse.json(
        { success: false, error: "Auth function URL not available" },
        { status: 500 }
      );
    }

    const response = await fetch(authFunctionUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        action: "refreshToken",
        refreshToken,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json(
        { success: false, error: errorText || "Auth function request failed" },
        { status: response.status }
      );
    }

    const result = await response.json();
    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Token refresh error:", error);
    const err = error as { name?: string; message?: string };
    
    return NextResponse.json(
      {
        success: false,
        error: err.message || "Failed to refresh tokens",
      },
      { status: 500 }
    );
  }
}

