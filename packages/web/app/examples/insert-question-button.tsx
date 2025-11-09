"use client";

import { useState } from "react";

/**
 * Example component showing a button that inserts a row into the questions table
 * 
 * This demonstrates how to insert data into the Iceberg questions table using
 * the /api/questions/insert endpoint.
 */
export default function InsertQuestionButton() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleInsertQuestion = async () => {
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const accessToken = localStorage.getItem("accessToken");
      
      if (!accessToken) {
        setError("Please log in first");
        setLoading(false);
        return;
      }

      // Example question data
      const questionData = {
        question: "What is your favorite programming language?",
        answer: "TypeScript",
        question_id: "example-001",
        source_file: "example-questions.json",
      };

      const response = await fetch("/api/questions/insert", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(questionData),
      });

      const data = await response.json();

      if (data.success) {
        setResult(`✓ Question inserted successfully! ID: ${data.questionId}`);
      } else {
        setError(data.error || data.message || "Failed to insert question");
      }
    } catch (err: any) {
      setError(err.message || "Failed to insert question");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border-2 border-zinc-200 bg-white p-6 dark:border-zinc-700 dark:bg-zinc-900">
      <h3 className="mb-4 text-xl font-semibold text-black dark:text-zinc-50">
        Insert Question Example
      </h3>
      
      <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        Click the button below to insert a sample question into the questions table.
      </p>

      <button
        onClick={handleInsertQuestion}
        disabled={loading}
        className="rounded-full bg-green-600 px-6 py-3 font-medium text-white transition-colors hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? "Inserting..." : "Insert Question"}
      </button>

      {result && (
        <div className="mt-4 rounded-lg border-2 border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-900/20">
          <p className="text-sm font-medium text-green-800 dark:text-green-200">
            {result}
          </p>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-lg border-2 border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
          <p className="text-sm font-medium text-red-800 dark:text-red-200">
            Error: {error}
          </p>
        </div>
      )}

      <div className="mt-6 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-800">
        <p className="mb-2 text-xs font-semibold uppercase text-zinc-500 dark:text-zinc-400">
          Example Data
        </p>
        <pre className="overflow-x-auto text-xs text-zinc-700 dark:text-zinc-300">
          {JSON.stringify(
            {
              question: "What is your favorite programming language?",
              answer: "TypeScript",
              question_id: "example-001",
              source_file: "example-questions.json",
            },
            null,
            2
          )}
        </pre>
      </div>
    </div>
  );
}

