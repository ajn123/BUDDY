import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";

export async function POST(request: NextRequest) {
  try {
    const { email, mode } = await request.json();

    if (!email) {
      return NextResponse.json(
        { success: false, error: "email is required" },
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
        action: "requestCode",
        email,
        mode: mode || "login", // Default to login if not specified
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
    console.error("Request code error:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to request verification code";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

