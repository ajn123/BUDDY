"use client";

import Image from "next/image";
import { useState } from "react";

export default function Home() {
  const [uploadStatus, setUploadStatus] = useState<{
    path: string;
    success: boolean;
    message: string;
  } | null>(null);

  const handleUpload = async (path: string) => {
    setUploadStatus(null);
    
    // Create a survey question text file
    const surveyQuestions = [
      "On a scale of 1-10, how satisfied are you with our product?",
      "What is your primary reason for using our service?",
      "How likely are you to recommend us to a friend?",
      "What feature would you like to see added next?",
      "What is your biggest pain point with our current offering?",
    ];
    
    const randomQuestion = surveyQuestions[Math.floor(Math.random() * surveyQuestions.length)];
    const fileName = `survey-question-${Date.now()}.txt`;
    const testFile = new File(
      [randomQuestion],
      fileName,
      { type: "text/plain" }
    );

    try {
      // Get presigned URL
      const presignedResponse = await fetch("/api/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          path,
          fileName,
          contentType: testFile.type,
        }),
      });

      const presignedData = await presignedResponse.json();
      
      if (!presignedData.success || !presignedData.url) {
        throw new Error(presignedData.error || "Failed to get presigned URL");
      }

      // Upload file directly to S3 using presigned URL
      const uploadResponse = await fetch(presignedData.url, {
        method: "PUT",
        body: testFile,
        headers: {
          "Content-Type": testFile.type,
        },
      });

      if (!uploadResponse.ok) {
        const errorText = await uploadResponse.text();
        throw new Error(`Upload failed: ${uploadResponse.status} ${errorText}`);
      }

      setUploadStatus({
        path,
        success: true,
        message: `File uploaded successfully to ${presignedData.key}`,
      });
    } catch (error) {
      setUploadStatus({
        path,
        success: false,
        message: error instanceof Error ? error.message : "Upload failed",
      });
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-between py-32 px-16 bg-white dark:bg-black sm:items-start">
        <Image
          className="dark:invert"
          src="/next.svg"
          alt="Next.js logo"
          width={100}
          height={20}
          priority
        />
        <div className="flex flex-col items-center gap-6 text-center sm:items-start sm:text-left">
          <h1 className="max-w-xs text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
            Survey Data Upload
          </h1>
          <p className="max-w-md text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            Upload a survey question to the raw/ folder. The Lambda function will automatically 
            process it and move it to the processed/ folder.
          </p>
        </div>
        
        <div className="flex flex-col gap-4 w-full">
          <div className="flex flex-col gap-4 text-base font-medium sm:flex-row">
            <button
              onClick={() => handleUpload("raw")}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 text-white transition-colors hover:bg-green-700 md:w-[200px]"
            >
              Upload Survey Question
            </button>
            <button
              onClick={() => handleUpload("processed")}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-red-600 px-5 text-white transition-colors hover:bg-red-700 md:w-[200px]"
            >
              Test Blocked Upload
            </button>
          </div>
          
          {uploadStatus && (
            <div
              className={`mt-4 p-4 rounded-lg ${
                uploadStatus.success
                  ? "bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-200"
                  : "bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200"
              }`}
            >
              <p className="font-semibold">
                {uploadStatus.success ? "✓ Success" : "✗ Failed"}
              </p>
              <p className="text-sm mt-1">
                Path: {uploadStatus.path}/
              </p>
              <p className="text-sm mt-1">{uploadStatus.message}</p>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
