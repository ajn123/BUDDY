import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Resource } from "sst";

export async function POST(request: NextRequest) {
  try {
    const { path, fileName, contentType } = await request.json();

    if (!path || !fileName) {
      return NextResponse.json(
        { error: "Missing path or fileName" },
        { status: 400 }
      );
    }

    const key = path.endsWith("/") ? `${path}${fileName}` : `${path}/${fileName}`;

    const command = new PutObjectCommand({
      Key: key,
      Bucket: Resource.BUDDYBucket.name,
      ContentType: contentType || "text/plain",
    });

    const url = await getSignedUrl(new S3Client({}), command, {
      expiresIn: 3600, // 1 hour
    });

    return NextResponse.json({
      success: true,
      url,
      key,
    });
  } catch (error: any) {
    console.error("Presigned URL error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to generate presigned URL",
      },
      { status: 500 }
    );
  }
}

