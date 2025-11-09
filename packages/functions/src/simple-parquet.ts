import { Resource } from "sst";
import { Handler } from "aws-lambda";
import { S3Event } from "aws-lambda";
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { createHash } from "crypto";

const s3Client = new S3Client({});

// Simple approach: Convert raw text files to JSON, then use Athena to convert to Parquet
// Or use a simpler format like JSONL that can be easily converted to Parquet later

export const handler: Handler<S3Event> = async (event) => {
  const bucketName = Resource.BUDDYBucket.name;

  for (const record of event.Records) {
    const sourceKey = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    
    if (!sourceKey.startsWith("raw/")) continue;

    try {
      // Read raw file
      const getObjectResponse = await s3Client.send(
        new GetObjectCommand({
          Bucket: bucketName,
          Key: sourceKey,
        })
      );

      const chunks: Uint8Array[] = [];
      if (getObjectResponse.Body) {
        for await (const chunk of getObjectResponse.Body as any) {
          chunks.push(chunk);
        }
      }
      const fileContent = Buffer.concat(chunks);
      const questionText = fileContent.toString("utf-8").trim();

      // Generate ID
      const questionId = createHash("sha256")
        .update(questionText)
        .digest("hex")
        .substring(0, 16);

      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      const day = now.getDate();

      // Create structured JSON
      const processedData = {
        id: questionId,
        question: questionText,
        answer: "",
        source_file: sourceKey,
        created_at: now.toISOString(),
        processed_at: now.toISOString(),
        year,
        month,
        day,
      };

      // Write as JSON to processed/ (can be converted to Parquet later via Athena)
      const processedKey = `processed/json/${year}/${month}/${day}/${questionId}.json`;
      
      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: processedKey,
          Body: JSON.stringify(processedData),
          ContentType: "application/json",
        })
      );

      console.log(`Processed: ${sourceKey} -> ${processedKey}`);
    } catch (error) {
      console.error(`Error processing ${sourceKey}:`, error);
    }
  }

  return { statusCode: 200, body: "Processed" };
};




