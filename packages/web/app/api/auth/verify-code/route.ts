import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { insertRow, generateUserId, addUserComputedFields } from "../../../lib/athena";
import type { Users } from "@BUDDY/lib/types";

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

    // If verification was successful and we have an access token, insert/update user in Athena
    if (result.success && result.accessToken) {
      try {
        // Get user details from Cognito
        const userResponse = await fetch(authFunctionUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            action: "getUser",
            accessToken: result.accessToken,
          }),
        });

        if (userResponse.ok) {
          const userData = await userResponse.json();
          const user = userData.user;
          const attributes = user.attributes || {};
          const userId = generateUserId(email);

          // Check if user already exists in Athena by querying
          // For now, we'll just try to insert - if it fails due to duplicate, that's okay
          // In the future, we could use MERGE or check first, but for simplicity we'll insert
          // and handle duplicates gracefully
          
          // Prepare user data for Athena insert
          const userInsert: Users = {
            email: email.toLowerCase().trim(),
            username: user.username || null,
            user_status: attributes["cognito:user_status"] || "CONFIRMED",
            is_admin: false, // Default to false, can be updated later
            name: attributes.name || attributes["custom:name"] || null,
            last_login_at: new Date(),
          };

          // Insert user into Athena
          // Auto-generated fields (id, created_at, year, month, day) are filled in automatically
          const insertResult = await insertRow({
            tableName: "users",
            data: userInsert,
            // generateId and addComputedFields are optional - will auto-generate if not provided
          });

          if (insertResult.success) {
            console.log(`User inserted/updated in Athena: ${email}`);
          } else {
            // If insert fails, it might be because user already exists
            // That's okay - we'll log it but not fail the auth flow
            console.warn(`User insert result for ${email}:`, insertResult.error || insertResult.message);
          }
        }
      } catch (athenaError: unknown) {
        console.error("Error inserting user into Athena:", athenaError);
        // Don't fail the auth flow if Athena insert fails
      }
    }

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

