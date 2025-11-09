import { NextRequest, NextResponse } from "next/server";
import { 
  getAccessToken, 
  verifyAccessToken,
  deleteRows,
} from "../../../lib/athena";

export async function DELETE(request: NextRequest) {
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

    // Delete all rows using the modular CRUD function
    const result = await deleteRows({
      tableName: "questions",
      // No whereClause means delete all rows
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || "Failed to delete questions",
          message: result.message,
          details: result.details,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: result.message || "All questions deleted successfully",
      queryExecutionId: result.queryExecutionId,
    });

  } catch (error: unknown) {
    const err = error as { code?: string; name?: string; message?: string };
    console.error("Error deleting questions:", err);
    
    const errorMessage = err.message || "Failed to delete questions";
    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}

