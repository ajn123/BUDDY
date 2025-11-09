import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";

export async function GET(request: NextRequest) {
  try {
    const authHeader = request.headers.get("authorization");
    
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json(
        { success: false, error: "Authorization header required" },
        { status: 401 }
      );
    }

    const accessToken = authHeader.substring(7);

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
        action: "getUser",
        accessToken,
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
    console.error("Get user error:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to get user";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

