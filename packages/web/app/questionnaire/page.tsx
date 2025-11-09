"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

// Questionnaire questions for buddy matching
const QUESTIONS = [
  {
    id: "interests",
    question: "What are your main interests? (Select all that apply)",
    type: "multi-select",
    options: [
      "Technology",
      "Sports",
      "Music",
      "Reading",
      "Travel",
      "Cooking",
      "Art",
      "Gaming",
      "Fitness",
      "Movies",
    ],
  },
  {
    id: "personality",
    question: "How would you describe your personality?",
    type: "single-select",
    options: [
      "Introverted",
      "Extroverted",
      "Ambivert (in between)",
    ],
  },
  {
    id: "communication",
    question: "How often do you prefer to communicate?",
    type: "single-select",
    options: [
      "Daily",
      "A few times a week",
      "Once a week",
      "As needed",
    ],
  },
  {
    id: "goals",
    question: "What are you looking for in a buddy?",
    type: "multi-select",
    options: [
      "Accountability partner",
      "Friend to chat with",
      "Share common interests",
      "Learn from each other",
      "Support and encouragement",
    ],
  },
  {
    id: "availability",
    question: "What time of day are you most available?",
    type: "single-select",
    options: [
      "Morning (6am-12pm)",
      "Afternoon (12pm-6pm)",
      "Evening (6pm-12am)",
      "Flexible",
    ],
  },
  {
    id: "timezone",
    question: "What timezone are you in?",
    type: "single-select",
    options: [
      "EST (Eastern)",
      "CST (Central)",
      "MST (Mountain)",
      "PST (Pacific)",
      "Other/International",
    ],
  },
];

export default function QuestionnairePage() {
  const router = useRouter();
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [responses, setResponses] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Check if user is authenticated
    const accessToken = localStorage.getItem("accessToken");
    if (!accessToken) {
      router.push("/login");
    }
  }, [router]);

  const handleResponse = (questionId: string, value: any) => {
    setResponses((prev) => ({
      ...prev,
      [questionId]: value,
    }));
  };

  const handleNext = () => {
    if (currentQuestion < QUESTIONS.length - 1) {
      setCurrentQuestion(currentQuestion + 1);
    } else {
      handleSubmit();
    }
  };

  const handleBack = () => {
    if (currentQuestion > 0) {
      setCurrentQuestion(currentQuestion - 1);
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);

    try {
      const accessToken = localStorage.getItem("accessToken");
      if (!accessToken) {
        throw new Error("Not authenticated");
      }

      // Check if all questions are answered
      const unanswered = QUESTIONS.filter((q) => !responses[q.id]);
      if (unanswered.length > 0) {
        setError(`Please answer all questions. Missing: ${unanswered.map((q) => q.question).join(", ")}`);
        setLoading(false);
        return;
      }

      const response = await fetch("/api/questionnaire/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          responses,
        }),
      });

      const data = await response.json();

      if (data.success) {
        router.push("/dashboard");
      } else {
        // Handle token expiration
        if (data.code === "TOKEN_EXPIRED" || response.status === 401) {
          // Clear tokens and redirect to login
          localStorage.removeItem("accessToken");
          localStorage.removeItem("idToken");
          localStorage.removeItem("refreshToken");
          router.push("/login?expired=true");
        } else {
          setError(data.error || data.message || "Failed to submit questionnaire");
        }
      }
    } catch (err: any) {
      setError(err.message || "Failed to submit questionnaire");
    } finally {
      setLoading(false);
    }
  };

  const question = QUESTIONS[currentQuestion];
  const progress = ((currentQuestion + 1) / QUESTIONS.length) * 100;
  const canProceed = responses[question.id] && (
    question.type === "single-select" 
      ? responses[question.id] 
      : Array.isArray(responses[question.id]) && responses[question.id].length > 0
  );

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-2xl flex-col items-center justify-center py-16 px-8">
        <div className="w-full max-w-lg space-y-8">
          {/* Progress bar */}
          <div className="w-full">
            <div className="mb-2 flex justify-between text-sm text-zinc-600 dark:text-zinc-400">
              <span>Question {currentQuestion + 1} of {QUESTIONS.length}</span>
              <span>{Math.round(progress)}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-2 rounded-full bg-green-600 transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          {/* Question */}
          <div className="space-y-6">
            <h1 className="text-2xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
              {question.question}
            </h1>

            {question.type === "single-select" && (
              <div className="space-y-3">
                {question.options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => handleResponse(question.id, option)}
                    className={`w-full rounded-lg border-2 p-4 text-left transition-colors ${
                      responses[question.id] === option
                        ? "border-green-600 bg-green-50 dark:bg-green-900/20"
                        : "border-zinc-300 bg-white hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:hover:border-zinc-500"
                    }`}
                  >
                    <span className="text-black dark:text-zinc-50">{option}</span>
                  </button>
                ))}
              </div>
            )}

            {question.type === "multi-select" && (
              <div className="space-y-3">
                {question.options.map((option) => {
                  const selected = Array.isArray(responses[question.id])
                    ? responses[question.id].includes(option)
                    : false;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => {
                        const current = Array.isArray(responses[question.id])
                          ? responses[question.id]
                          : [];
                        const updated = selected
                          ? current.filter((item: string) => item !== option)
                          : [...current, option];
                        handleResponse(question.id, updated);
                      }}
                      className={`w-full rounded-lg border-2 p-4 text-left transition-colors ${
                        selected
                          ? "border-green-600 bg-green-50 dark:bg-green-900/20"
                          : "border-zinc-300 bg-white hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-800 dark:hover:border-zinc-500"
                      }`}
                    >
                      <span className="text-black dark:text-zinc-50">{option}</span>
                      {selected && (
                        <span className="ml-2 text-green-600">✓</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Error message */}
          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-900/20 p-4 text-red-800 dark:text-red-200">
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}

          {/* Navigation buttons */}
          <div className="flex gap-4">
            <button
              type="button"
              onClick={handleBack}
              disabled={currentQuestion === 0}
              className="flex-1 rounded-full border-2 border-zinc-300 bg-white px-5 py-3 font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            >
              Back
            </button>
            <button
              type="button"
              onClick={handleNext}
              disabled={!canProceed || loading}
              className="flex-1 rounded-full bg-green-600 px-5 py-3 font-medium text-white transition-colors hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading
                ? "Submitting..."
                : currentQuestion === QUESTIONS.length - 1
                ? "Submit"
                : "Next"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

