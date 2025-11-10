"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

function InsertQuestionButton() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleInsertQuestion = async () => {
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const accessToken = localStorage.getItem("accessToken");
      
      if (!accessToken) {
        setError("Please log in first to insert questions");
        setLoading(false);
        return;
      }

      const response = await fetch("/api/questions/insert", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          question: "What is your favorite way to start the day?",
          answer: "A good cup of coffee and a morning walk",
          question_id: "example-001",
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || data.message || "Failed to insert question");
      }

      setResult(`✓ Question inserted successfully! ID: ${data.questionId}`);
    } catch (err: unknown) {
      const error = err as { message?: string };
      setError(error.message || "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-lg border-2 border-zinc-200 bg-white p-6 dark:border-zinc-700 dark:bg-zinc-900">
      <h3 className="mb-4 text-xl font-semibold text-black dark:text-zinc-50">
        Insert Question Example
      </h3>
      <button
        onClick={handleInsertQuestion}
        disabled={loading}
        className="rounded-full bg-blue-600 px-6 py-2 font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-zinc-400 disabled:cursor-not-allowed"
      >
        {loading ? "Inserting..." : "Insert Question"}
      </button>
      {result && (
        <div className="mt-4 rounded-lg bg-green-50 p-4 text-green-800 dark:bg-green-900/20 dark:text-green-200">
          {result}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg bg-red-50 p-4 text-red-800 dark:bg-red-900/20 dark:text-red-200">
          Error: {error}
        </div>
      )}
    </div>
  );
}

function DeleteAllQuestionsButton() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const handleDeleteAll = async () => {
    if (!confirmed) {
      setConfirmed(true);
      return;
    }

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const accessToken = localStorage.getItem("accessToken");
      
      if (!accessToken) {
        setError("Please log in first");
        setLoading(false);
        setConfirmed(false);
        return;
      }

      const response = await fetch("/api/questions/delete-all", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || data.message || "Failed to delete questions");
      }

      setResult(`✓ All questions deleted successfully!`);
      setConfirmed(false);
    } catch (err: unknown) {
      const error = err as { message?: string };
      setError(error.message || "An error occurred");
      setConfirmed(false);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    setConfirmed(false);
    setError(null);
  };

  return (
    <div className="rounded-lg border-2 border-red-200 bg-white p-6 dark:border-red-700 dark:bg-zinc-900">
      <h3 className="mb-4 text-xl font-semibold text-black dark:text-zinc-50">
        Delete All Questions
      </h3>
      {!confirmed ? (
        <button
          onClick={handleDeleteAll}
          disabled={loading}
          className="rounded-full bg-red-600 px-6 py-2 font-medium text-white transition-colors hover:bg-red-700 disabled:bg-zinc-400 disabled:cursor-not-allowed"
        >
          {loading ? "Deleting..." : "Delete All Questions"}
        </button>
      ) : (
        <div className="space-y-4">
          <p className="text-sm font-semibold text-red-800 dark:text-red-200">
            ⚠️ Warning: This will delete ALL questions from the table. This action cannot be undone.
          </p>
          <div className="flex gap-3">
            <button
              onClick={handleDeleteAll}
              disabled={loading}
              className="rounded-full bg-red-600 px-6 py-2 font-medium text-white transition-colors hover:bg-red-700 disabled:bg-zinc-400 disabled:cursor-not-allowed"
            >
              {loading ? "Deleting..." : "Yes, Delete All"}
            </button>
            <button
              onClick={handleCancel}
              disabled={loading}
              className="rounded-full bg-zinc-200 px-6 py-2 font-medium text-zinc-700 transition-colors hover:bg-zinc-300 dark:bg-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-600"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {result && (
        <div className="mt-4 rounded-lg bg-green-50 p-4 text-green-800 dark:bg-green-900/20 dark:text-green-200">
          {result}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg bg-red-50 p-4 text-red-800 dark:bg-red-900/20 dark:text-red-200">
          Error: {error}
        </div>
      )}
    </div>
  );
}

interface BuddyMatch {
  match_id: string;
  user1_id: string;
  user2_id: string;
  user1_email: string;
  user2_email: string;
  match_score: number;
  week_start: string;
  week_end: string;
  status: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [match, setMatch] = useState<BuddyMatch | null>(null);
  const [buddyEmail, setBuddyEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasQuestionnaire, setHasQuestionnaire] = useState(false);
  const [etlTesting, setEtlTesting] = useState<string | null>(null); // Track which table is being tested
  const [etlResults, setEtlResults] = useState<Record<string, string>>({}); // Results per table

  useEffect(() => {
    const accessToken = localStorage.getItem("accessToken");
    if (!accessToken) {
      router.push("/login");
      return;
    }

    // Check if user has completed questionnaire
    fetch("/api/questionnaire/check", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.hasQuestionnaire) {
          setHasQuestionnaire(true);
          // Load current match
          loadMatch(accessToken);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("Error checking questionnaire:", err);
        setLoading(false);
      });
  }, [router]);

  const loadMatch = async (accessToken: string) => {
    try {
      const response = await fetch("/api/buddy/current", {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await response.json();

      if (data.success && data.match) {
        setMatch(data.match);
        // Determine which email is the buddy (not the current user)
        const userResponse = await fetch("/api/auth/user", {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const userData = await userResponse.json();
        const currentEmail = userData.user?.attributes?.email?.toLowerCase();
        
        if (data.match.user1_email.toLowerCase() === currentEmail) {
          setBuddyEmail(data.match.user2_email);
        } else {
          setBuddyEmail(data.match.user1_email);
        }
      } else if (data.message) {
        setError(data.message);
      }
    } catch (err: unknown) {
      console.error("Error loading match:", err);
      setError("Failed to load buddy information");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("idToken");
    localStorage.removeItem("refreshToken");
    router.push("/login");
  };

  const handleTestETL = async (tableName: string) => {
    setEtlTesting(tableName);
    setEtlResults(prev => ({ ...prev, [tableName]: "Uploading test data..." }));
    
    try {
      const accessToken = localStorage.getItem("accessToken");
      
      // Step 1: Upload test data to S3
      const uploadResponse = await fetch("/api/etl/upload-test-data", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ tableName }),
      });

      const uploadData = await uploadResponse.json();

      if (!uploadData.success) {
        setEtlResults(prev => ({
          ...prev,
          [tableName]: `✗ Error uploading test data: ${uploadData.error || uploadData.message}`
        }));
        return;
      }

      setEtlResults(prev => ({
        ...prev,
        [tableName]: `✓ Test data uploaded (${uploadData.files?.length || 0} files)\nStarting ETL job...`
      }));

      // Step 2: Start ETL job
      const response = await fetch("/api/etl/test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ tableName }),
      });

      const data = await response.json();

      if (data.success) {
        setEtlResults(prev => ({
          ...prev,
          [tableName]: `✓ Success! Test data uploaded and Glue job started.\nJob Run ID: ${data.jobRunId}\nTable: ${tableName}\nTime: ${new Date().toLocaleTimeString()}`
        }));
      } else {
        setEtlResults(prev => ({
          ...prev,
          [tableName]: `✗ Error starting ETL: ${data.error || data.message || "Unknown error"}`
        }));
      }
    } catch (err: unknown) {
      const error = err as { message?: string };
      setEtlResults(prev => ({
        ...prev,
        [tableName]: `✗ Error: ${error.message || "Failed to process"}`
      }));
    } finally {
      setEtlTesting(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
        <div className="text-center">
          <p className="text-zinc-600 dark:text-zinc-400">Loading...</p>
        </div>
      </div>
    );
  }

  if (!hasQuestionnaire) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
        <main className="flex min-h-screen w-full max-w-2xl flex-col items-center justify-center py-16 px-8">
          <div className="w-full max-w-lg space-y-8 text-center">
            <h1 className="text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
              Welcome to Find a Buddy!
            </h1>
            <p className="text-lg text-zinc-600 dark:text-zinc-400">
              Complete a short questionnaire to get matched with a buddy for the week.
            </p>
            <button
              onClick={() => router.push("/questionnaire")}
              className="rounded-full bg-green-600 px-8 py-4 text-lg font-medium text-white transition-colors hover:bg-green-700"
            >
              Start Questionnaire
            </button>
            <button
              onClick={handleLogout}
              className="block w-full text-sm text-zinc-600 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              Logout
            </button>
          </div>
        </main>
      </div>
    );
  }

  const weekEnd = match ? new Date(match.week_end) : null;
  const daysRemaining = weekEnd
    ? Math.max(0, Math.ceil((weekEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0;

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-between py-16 px-8">
        <div className="w-full space-y-8">
          {/* Header */}
          <div className="flex items-center justify-between">
            <h1 className="text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
              Your Buddy
              {match?.user2_email}
            </h1>
            <button
              onClick={handleLogout}
              className="rounded-full bg-zinc-200 px-4 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              Logout
            </button>
          </div>

          {/* Match Card */}
          {match && buddyEmail ? (
            <div className="rounded-lg border-2 border-zinc-300 bg-white p-8 dark:border-zinc-600 dark:bg-zinc-800">
              <div className="space-y-6">
                {/* Match Score */}
                <div className="text-center">
                  <p className="text-sm text-zinc-600 dark:text-zinc-400">
                    Compatibility Score
                  </p>
                  <p className="text-4xl font-bold text-green-600">
                    {match.match_score}%
                  </p>
                </div>

                {/* Buddy Info */}
                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Your Buddy
                    </p>
                    <p className="text-xl font-semibold text-black dark:text-zinc-50">
                      {buddyEmail}
                    </p>
                  </div>

                  {/* Week Info */}
                  <div className="rounded-lg bg-zinc-100 p-4 dark:bg-zinc-900">
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      This match is active for this week
                    </p>
                    <p className="text-lg font-semibold text-black dark:text-zinc-50">
                      {daysRemaining} {daysRemaining === 1 ? "day" : "days"} remaining
                    </p>
                    <p className="text-sm text-zinc-600 dark:text-zinc-400">
                      New matches are assigned weekly
                    </p>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-4">
                  <button
                    onClick={() => {
                      // TODO: Open messaging interface
                      alert("Messaging feature coming soon!");
                    }}
                    className="flex-1 rounded-full bg-green-600 px-6 py-3 font-medium text-white transition-colors hover:bg-green-700"
                  >
                    Message Your Buddy
                  </button>
                </div>
              </div>
            </div>
          ) : error ? (
            <div className="rounded-lg border-2 border-red-300 bg-red-50 p-8 dark:border-red-600 dark:bg-red-900/20">
              <p className="text-lg font-semibold text-red-800 dark:text-red-200">
                No Active Match
              </p>
              <p className="mt-2 text-red-600 dark:text-red-300">
                {error}
              </p>
              <p className="mt-4 text-sm text-red-600 dark:text-red-300">
                We&apos;re working on finding you a great match! Check back soon or complete the questionnaire again.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border-2 border-zinc-300 bg-white p-8 dark:border-zinc-600 dark:bg-zinc-800">
              <p className="text-center text-zinc-600 dark:text-zinc-400">
                Finding your match...
              </p>
            </div>
          )}

          {/* Insert Question Button Section */}
          <div className="mt-8 space-y-4">
            <InsertQuestionButton />
            <DeleteAllQuestionsButton />
          </div>

          {/* ETL Testing Section */}
          <div className="mt-8 rounded-lg border-2 border-blue-200 bg-blue-50 p-6 dark:border-blue-800 dark:bg-blue-900/20">
            <h2 className="mb-4 text-xl font-bold text-blue-900 dark:text-blue-100">
              Universal ETL Testing
            </h2>
            <p className="mb-4 text-sm text-blue-800 dark:text-blue-200">
              Test the universal ETL process for different tables. Each button runs the same Glue job with a different table name.
            </p>
            
            <div className="space-y-4">
              {/* Test Buttons Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  { name: "answers", label: "Answers", description: "Test answers table" },
                  { name: "users", label: "Users", description: "Test users table" },
                  { name: "questionnaire_responses", label: "Questionnaire", description: "Test questionnaire responses" },
                  { name: "buddy_matches", label: "Buddy Matches", description: "Test buddy matches table" },
                ].map(({ name, label, description }) => (
                  <div key={name} className="space-y-2">
                    <button
                      onClick={() => handleTestETL(name)}
                      disabled={etlTesting !== null}
                      className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:bg-blue-400 disabled:cursor-not-allowed"
                    >
                      {etlTesting === name ? "Starting..." : `Test ${label}`}
                    </button>
                    <p className="text-xs text-blue-700 dark:text-blue-300">{description}</p>
                  </div>
                ))}
              </div>

              {/* Results Display */}
              {Object.keys(etlResults).length > 0 && (
                <div className="mt-4 space-y-2">
                  <h3 className="text-sm font-semibold text-blue-900 dark:text-blue-100">
                    Test Results:
                  </h3>
                  {Object.entries(etlResults).map(([tableName, result]) => (
                    <div
                      key={tableName}
                      className={`rounded-lg p-3 ${
                        result.startsWith("✓")
                          ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-200"
                          : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200"
                      }`}
                    >
                      <p className="text-xs font-semibold mb-1">{tableName}</p>
                      <p className="text-xs font-mono whitespace-pre-wrap">{result}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-4 text-xs text-blue-700 dark:text-blue-300">
                <p className="font-semibold mb-1">How it works:</p>
                <ul className="list-disc list-inside space-y-1">
                  <li>Same Glue job (<code>universal-etl</code>) processes all tables</li>
                  <li>Loads schema from <code>schemas/{"{"}table{"}"}-schema.json</code> or Glue</li>
                  <li>Reads JSON from <code>{"s3://bucket/raw/{table}/*.json"}</code></li>
                  <li>Writes to <code>{"s3://bucket/processed/{table}/"}</code></li>
                  <li>Auto-detects primary key and generates partitions</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

