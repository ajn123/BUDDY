import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";

export async function POST(request: NextRequest) {
  try {
    const { email, code, session } = await request.json();

    if (!email || !code || !session) {
      return NextResponse.json(
        { success: false, error: "email, code, and session are required" },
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
        action: "verifyCode",
        email,
        code,
        session,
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
    console.error("Verify code error:", error);
    const errorMessage = error instanceof Error ? error.message : "Failed to verify code";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

