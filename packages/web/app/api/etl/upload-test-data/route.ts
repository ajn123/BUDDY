import { NextRequest, NextResponse } from "next/server";
import { Resource } from "sst";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";

const s3Client = new S3Client({ region: process.env.AWS_REGION || "us-east-1" });

/**
 * Generate sample test data for a table
 */
function generateTestData(tableName: string): any[] {
  const now = new Date();
  const timestamp = now.toISOString();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();

  switch (tableName) {
    case "answers":
      return [
        {
          answer_id: `test-answer-${Date.now()}-1`,
          question_id: "test-question-1",
          user_id: "test-user-1",
          answer_text: "Sample answer text for testing",
          answer_value: 5,
          created_at: timestamp,
          year,
          month,
          day,
        },
        {
          answer_id: `test-answer-${Date.now()}-2`,
          question_id: "test-question-2",
          user_id: "test-user-2",
          answer_text: "Another test answer",
          answer_value: 3,
          created_at: timestamp,
          year,
          month,
          day,
        },
      ];

    case "users":
      return [
        {
          user_id: `test-user-${Date.now()}-1`,
          email: `test-user-1-${Date.now()}@example.com`,
          username: "testuser1",
          user_status: "active",
          created_at: timestamp,
          last_login_at: timestamp,
          name: "Test User One",
          year,
          month,
          day,
        },
        {
          user_id: `test-user-${Date.now()}-2`,
          email: `test-user-2-${Date.now()}@example.com`,
          username: "testuser2",
          user_status: "active",
          created_at: timestamp,
          last_login_at: timestamp,
          name: "Test User Two",
          year,
          month,
          day,
        },
      ];

    case "questionnaire_responses":
      return [
        {
          user_id: `test-user-${Date.now()}`,
          email: `test-${Date.now()}@example.com`,
          responses: JSON.stringify({
            question1: "Answer 1",
            question2: "Answer 2",
            question3: "Answer 3",
          }),
          completed_at: timestamp,
          year,
          month,
          day,
        },
      ];

    case "buddy_matches":
      return [
        {
          match_id: `test-match-${Date.now()}`,
          user1_id: "test-user-1",
          user2_id: "test-user-2",
          user1_email: "user1@example.com",
          user2_email: "user2@example.com",
          match_score: 85.5,
          week_start: timestamp,
          week_end: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString(),
          status: "active",
          created_at: timestamp,
          year,
          month,
          day,
        },
      ];

    default:
      return [
        {
          id: `test-${tableName}-${Date.now()}`,
          created_at: timestamp,
          year,
          month,
          day,
        },
      ];
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { tableName } = body;

    if (!tableName) {
      return NextResponse.json(
        { error: "tableName is required" },
        { status: 400 }
      );
    }

    const bucketName = Resource.BUDDYBucket.name;
    if (!bucketName) {
      return NextResponse.json(
        { error: "Bucket name not available from SST Resource" },
        { status: 500 }
      );
    }

    // Generate test data
    const testData = generateTestData(tableName);
    const now = new Date();
    const timestamp = Date.now();

    // Upload each record as a separate JSON file
    const uploadedFiles: string[] = [];

    for (let i = 0; i < testData.length; i++) {
      const record = testData[i];
      const fileName = `${tableName}_test_${timestamp}_${i + 1}.json`;
      const key = `raw/${tableName}/${fileName}`;

      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: key,
          Body: JSON.stringify(record, null, 2),
          ContentType: "application/json",
        })
      );

      uploadedFiles.push(key);
    }

    return NextResponse.json({
      success: true,
      message: `Uploaded ${testData.length} test record(s) for ${tableName}`,
      files: uploadedFiles,
      tableName,
    });
  } catch (error: any) {
    console.error("Error uploading test data:", error);
    
    // Handle AWS credential expiration
    if (error.code === "ExpiredToken" || error.name === "ExpiredTokenException") {
      console.error("AWS credentials expired - this is a server-side issue");
      return NextResponse.json(
        {
          error: "Service temporarily unavailable",
          message: "AWS credentials expired. Please try again in a moment.",
          code: "SERVICE_ERROR",
        },
        { status: 503 }
      );
    }
    
    return NextResponse.json(
      {
        error: "Failed to upload test data",
        message: error.message || "Unknown error",
      },
      { status: 500 }
    );
  }
}

