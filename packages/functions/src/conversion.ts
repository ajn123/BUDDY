import { Resource } from "sst";
import { Handler } from "aws-lambda";
import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { S3Event } from "aws-lambda";

const s3Client = new S3Client({});

export const handler: Handler<S3Event> = async (event) => {
  console.log("Processing S3 event:", JSON.stringify(event, null, 2));

  const bucketName = Resource.BUDDYBucket.name;;

  // Process each S3 record in the event
  for (const record of event.Records) {
    const sourceKey = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
    const sourceBucket = record.s3.bucket.name;

    console.log(`Processing file: ${sourceKey} from bucket: ${sourceBucket}`);

    try {
      // Read the survey question file from raw/ zone
      const getObjectResponse = await s3Client.send(
        new GetObjectCommand({
          Bucket: sourceBucket,
          Key: sourceKey,
        })
      );

      // Read the file content
      const chunks: Uint8Array[] = [];
      if (getObjectResponse.Body) {
        for await (const chunk of getObjectResponse.Body as any) {
          chunks.push(chunk);
        }
      }
      const fileContent = Buffer.concat(chunks);
      const surveyQuestion = fileContent.toString("utf-8");

      console.log(`Read survey question: ${surveyQuestion}`);

      // Process the survey question (add metadata, transform, etc.)
      const processedData = {
        question: surveyQuestion,
        processedAt: new Date().toISOString(),
        sourceFile: sourceKey,
        processedBy: "ConversionFunction",
        status: "processed",
      };

      // Convert to JSON string
      const processedContent = JSON.stringify(processedData, null, 2);
      
      // Generate processed file name (remove raw/ prefix and add .json extension)
      const fileName = sourceKey.replace("raw/", "").replace(".txt", "");
      const processedKey = `processed/${fileName}-processed.json`;

      // Write to processed/ zone
      await s3Client.send(
        new PutObjectCommand({
          Bucket: bucketName,
          Key: processedKey,
          Body: processedContent,
          ContentType: "application/json",
          Metadata: {
            source: sourceKey,
            processedAt: new Date().toISOString(),
          },
        })
      );

      console.log(`Successfully processed: ${sourceKey} -> ${processedKey}`);
    } catch (error) {
      console.error(`Error processing ${sourceKey}:`, error);
      // Continue processing other files even if one fails
    }
  }

  return {
    statusCode: 200,
    body: `Processed ${event.Records.length} file(s)`,
  };
};
