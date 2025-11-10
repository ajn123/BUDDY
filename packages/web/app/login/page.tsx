"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "verify">("email");
  const [mode, setMode] = useState<"signup" | "login">("login");
  const [session, setSession] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expiredMessage, setExpiredMessage] = useState<string | null>(null);

  useEffect(() => {
    // Check if redirected due to token expiration
    if (searchParams?.get("expired") === "true") {
      setExpiredMessage("Your session has expired. Please log in again.");
    }
  }, [searchParams]);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/request-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, mode }),
      });

      const data = await response.json();

      if (data.success) {
        if (data.accessToken) {
          // Already authenticated
          localStorage.setItem("accessToken", data.accessToken);
          localStorage.setItem("idToken", data.idToken);
          if (data.refreshToken) {
            localStorage.setItem("refreshToken", data.refreshToken);
          }
          router.push("/");
        } else if (data.session) {
          // Need to verify code
          setSession(data.session);
          setStep("verify");
        } else {
          setError("Unexpected response from server");
        }
      } else {
        setError(data.error || "Failed to request verification code");
      }
    } catch (err: any) {
      setError(err.message || "Failed to request verification code");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!session) {
      setError("Session not found. Please request a new code.");
      setStep("email");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/auth/verify-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          code,
          session,
        }),
      });

      const data = await response.json();

      if (data.success && data.accessToken) {
        // Confirmed user - logged in immediately with tokens
        // Store tokens
        localStorage.setItem("accessToken", data.accessToken);
        localStorage.setItem("idToken", data.idToken);
        if (data.refreshToken) {
          localStorage.setItem("refreshToken", data.refreshToken);
        }
        router.push("/");
      } else if (data.success && data.session) {
        // Unconfirmed user - need to verify code
        setSession(data.session);
        setStep("verify");
      } else {
        setError(data.error || "Invalid verification code");
      }
    } catch (err: any) {
      setError(err.message || "Failed to verify code");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-md flex-col items-center justify-center py-16 px-8">
        <div className="w-full max-w-sm space-y-8">
          <div className="text-center">
            <h1 className="text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
              {step === "email" ? (mode === "login" ? "Login" : "Sign Up") : "Verify Code"}
            </h1>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {step === "email"
                ? mode === "login"
                  ? "Enter your email to receive a verification code"
                  : "Create an account with your email"
                : "Enter the verification code sent to your email"}
            </p>
          </div>

          {expiredMessage && (
            <div className="rounded-lg bg-yellow-50 dark:bg-yellow-900/20 p-4 text-yellow-800 dark:text-yellow-200">
              <p className="text-sm font-medium">{expiredMessage}</p>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-900/20 p-4 text-red-800 dark:text-red-200">
              <p className="text-sm font-medium">{error}</p>
            </div>
          )}

          {step === "email" ? (
            <div className="space-y-4">
              <form onSubmit={handleRequestCode} className="space-y-4">
                <div>
                  <label
                    htmlFor="email"
                    className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Email Address
                  </label>
                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-black shadow-sm focus:border-green-500 focus:outline-none focus:ring-green-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                  />
                </div>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError(null);
                    }}
                    disabled={loading}
                    className="flex-1 rounded-full border-2 border-zinc-300 bg-white px-5 py-3 font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:border-zinc-400 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signup");
                      setError(null);
                    }}
                    disabled={loading}
                    className="flex-1 rounded-full border-2 border-zinc-300 bg-white px-5 py-3 font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:border-zinc-400 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                  >
                    Sign Up
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loading || !email}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 py-3 text-white transition-colors hover:bg-green-700 disabled:opacity-50"
                >
                  {loading
                    ? "Sending..."
                    : mode === "login"
                    ? "Send Verification Code"
                    : "Create Account"}
                </button>
              </form>
            </div>
          ) : (
            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div>
                <label
                  htmlFor="code"
                  className="block text-sm font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Verification Code
                </label>
                <input
                  id="code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter verification code"
                  required
                  className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-center text-2xl tracking-widest text-black shadow-sm focus:border-green-500 focus:outline-none focus:ring-green-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-green-600 px-5 py-3 text-white transition-colors hover:bg-green-700 disabled:opacity-50"
              >
                {loading ? "Verifying..." : "Verify Code"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setCode("");
                  setSession(null);
                  setError(null);
                }}
                className="w-full text-sm text-zinc-600 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                Use a different email address
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}

