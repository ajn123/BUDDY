import { NextRequest, NextResponse } from "next/server";
import { 
  getAccessToken, 
  verifyAccessToken,
  insertRow,
} from "../../../lib/athena";
import type { Questions } from "@BUDDY/lib/types";

export async function POST(request: NextRequest) {
  try {
    // Authenticate request
    const accessToken = getAccessToken(request.headers.get("authorization"));
    if (!accessToken) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const authError = await verifyAccessToken(accessToken);
    if (authError) return authError;

    // Extract question data from request body
    const body = await request.json();
    const {
      question,
      answer,
      source_file,
    } = body;

    if (!question) {
      return NextResponse.json(
        { success: false, error: "Question text is required" },
        { status: 400 }
      );
    }

    // Insert row using the modular CRUD function
    // The insertRow function works with any table defined in types.ts
    // Auto-generated fields (id, created_at, processed_at, etc.) are optional
    const insertData: Questions = {
      question,
      answer: answer || null,
      source_file: source_file || null,
    };

    const result = await insertRow({
      tableName: "questions",
      data: insertData,
      // generateId and addComputedFields are optional - will auto-generate if not provided
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || "Failed to insert question",
          message: result.message,
          details: result.details,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "Question inserted successfully",
      questionId: result.id,
      queryExecutionId: result.queryExecutionId,
    });

  } catch (error: unknown) {
    const err = error as { code?: string; name?: string; message?: string };
    console.error("Error inserting question:", err);
    
    const errorMessage = err.message || "Failed to insert question";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

