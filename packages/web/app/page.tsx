"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    // Check if user is authenticated
    const accessToken = localStorage.getItem("accessToken");
    if (accessToken) {
      setIsAuthenticated(true);
      // Redirect authenticated users to dashboard
      router.push("/dashboard");
    }
  }, [router]);

  if (isAuthenticated) {
    return null; // Will redirect
  }

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 font-sans dark:bg-black">
      {/* Hero Section */}
      <main className="flex flex-1 flex-col">
        {/* Navigation */}
        <nav className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
            <h1 className="text-2xl font-bold text-black dark:text-zinc-50">
              Find a Buddy
            </h1>
            <div className="flex gap-4">
              <button
                onClick={() => router.push("/login")}
                className="rounded-full border-2 border-zinc-300 bg-white px-6 py-2 font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              >
                Sign In
              </button>
              <button
                onClick={() => router.push("/login")}
                className="rounded-full bg-green-600 px-6 py-2 font-medium text-white transition-colors hover:bg-green-700"
              >
                Get Started
              </button>
            </div>
          </div>
        </nav>

        {/* Hero with Good Morning Background */}
        <section className="relative mx-auto flex min-h-[600px] max-w-7xl flex-col items-center justify-center overflow-hidden px-6 py-24 text-center">
          {/* Animated Good Morning Background */}
          <div className="absolute inset-0 z-0 overflow-hidden">
            {[
              "Good Morning", "Buenos Días", "Bonjour", "Guten Morgen", "Buongiorno",
              "おはよう", "Bom Dia", "Доброе утро", "صباح الخير", "Selamat Pagi",
              "좋은 아침", "早上好", "God Morgon", "Goedemorgen", "Hyvää Huomenta",
              "Dobré Ráno", "Bună Dimineața", "Dzień Dobry", "Kalimera", "Dobro Jutro",
              "Jó Reggelt", "Labas Rytas", "Dobrý Ráno", "Good Morning", "Buenos Días",
              "Bonjour", "Guten Morgen", "Buongiorno", "おはよう", "Bom Dia",
              "Доброе утро", "صباح الخير", "Selamat Pagi", "좋은 아침", "早上好",
              "God Morgon", "Goedemorgen", "Hyvää Huomenta", "Dobré Ráno", "Bună Dimineața",
              "Dzień Dobry", "Kalimera", "Dobro Jutro", "Jó Reggelt", "Labas Rytas",
              "Dobrý Ráno", "Good Morning", "Buenos Días", "Bonjour", "Guten Morgen",
              "Buongiorno", "おはよう", "Bom Dia", "Доброе утро", "صباح الخير",
            ].map((greeting, index) => {
              // Create varied positioning and sizing
              const size = 0.75 + (index % 4) * 0.25; // 0.75x to 1.75x
              const rotation = (index % 7) * 5 - 15; // -15 to +15 degrees
              const xPos = (index * 23.7) % 100; // Scattered X position
              const yPos = (index * 37.3) % 100; // Scattered Y position
              const opacity = 0.15 + (index % 3) * 0.1; // 0.15 to 0.35
              const duration = 8 + (index % 6) * 2; // 8 to 18 seconds
              
              return (
                <div
                  key={index}
                  className="absolute font-medium text-zinc-300 dark:text-zinc-500"
                  style={{
                    left: `${xPos}%`,
                    top: `${yPos}%`,
                    fontSize: `${size}rem`,
                    transform: `rotate(${rotation}deg)`,
                    opacity: opacity,
                    animation: `float ${duration}s ease-in-out infinite`,
                    animationDelay: `${(index * 0.15) % 3}s`,
                    pointerEvents: 'none',
                  }}
                >
                  {greeting}
                </div>
              );
            })}
          </div>

          <div className="relative z-10">
            <h2 className="mb-6 text-5xl font-bold leading-tight text-black dark:text-zinc-50 sm:text-6xl">
              Connect with someone new
              <br />
              <span className="text-green-600">every week</span>
            </h2>
            <div className="mb-4 rounded-lg border-2 border-green-200 bg-green-50 p-4 dark:border-green-800 dark:bg-green-900/20">
              <p className="text-lg font-semibold text-green-800 dark:text-green-200">
                ✨ One Simple Commitment: Say "Good Morning" Every Day
              </p>
            </div>
            <p className="mb-12 max-w-2xl text-xl text-zinc-600 dark:text-zinc-400">
              In a world where loneliness is on the rise, sometimes all you need is someone to say good morning to.
            </p>
            <button
              onClick={() => router.push("/login")}
              className="rounded-full bg-green-600 px-8 py-4 text-lg font-medium text-white transition-colors hover:bg-green-700"
            >
              Find Your Buddy
            </button>
          </div>
        </section>

        {/* Problem Section */}
        <section className="border-t border-zinc-200 bg-white py-24 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-16 text-center">
              <h3 className="mb-4 text-3xl font-bold text-black dark:text-zinc-50">
                The Loneliness Epidemic
              </h3>
              <p className="mx-auto max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
                We're facing an unprecedented crisis of connection
              </p>
            </div>

            <div className="grid gap-8 md:grid-cols-3">
              {/* Stat 1 */}
              <div className="rounded-lg border-2 border-zinc-200 bg-zinc-50 p-8 dark:border-zinc-700 dark:bg-zinc-800">
                <div className="mb-4 text-4xl font-bold text-red-600">1 in 3</div>
                <h4 className="mb-2 text-xl font-semibold text-black dark:text-zinc-50">
                  Adults Feel Lonely
                </h4>
                <p className="text-zinc-600 dark:text-zinc-400">
                  Research shows that loneliness affects over a third of adults, with rates increasing every year.
                </p>
              </div>

              {/* Stat 2 */}
              <div className="rounded-lg border-2 border-zinc-200 bg-zinc-50 p-8 dark:border-zinc-700 dark:bg-zinc-800">
                <div className="mb-4 text-4xl font-bold text-orange-600">50%</div>
                <h4 className="mb-2 text-xl font-semibold text-black dark:text-zinc-50">
                  Fewer Close Friends
                </h4>
                <p className="text-zinc-600 dark:text-zinc-400">
                  People today have significantly fewer close friendships compared to previous generations.
                </p>
              </div>

              {/* Stat 3 */}
              <div className="rounded-lg border-2 border-zinc-200 bg-zinc-50 p-8 dark:border-zinc-700 dark:bg-zinc-800">
                <div className="mb-4 text-4xl font-bold text-blue-600">2x</div>
                <h4 className="mb-2 text-xl font-semibold text-black dark:text-zinc-50">
                  Higher Risk
                </h4>
                <p className="text-zinc-600 dark:text-zinc-400">
                  Chronic loneliness increases the risk of depression, anxiety, and other mental health issues.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Important Notice Sections */}
        <section className="border-t border-zinc-200 bg-white py-16 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto max-w-4xl space-y-6 px-6">
            {/* Friends Come First Tile */}
            <div className="rounded-lg border-2 border-blue-200 bg-blue-50 p-8 dark:border-blue-800 dark:bg-blue-900/20">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/30">
                  <span className="text-2xl">🤝</span>
                </div>
                <div className="flex-1">
                  <h3 className="mb-3 text-2xl font-bold text-blue-900 dark:text-blue-100">
                    Friends Come First
                  </h3>
                  <div className="space-y-3 text-blue-800 dark:text-blue-200">
                    <p className="text-lg font-semibold">
                      This is not a dating app.
                    </p>
                    <p>
                      Find a Buddy is about building platonic friendships and connections. We're here to help you find someone to say "good morning" to—a friend, a buddy, someone to check in with. No romantic expectations, no pressure, just genuine human connection.
                    </p>
                    <p className="font-medium">
                      Friends come first. Always.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Not For Profit Tile */}
            <div className="rounded-lg border-2 border-purple-200 bg-purple-50 p-8 dark:border-purple-800 dark:bg-purple-900/20">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-purple-100 dark:bg-purple-900/30">
                  <span className="text-2xl">❤️</span>
                </div>
                <div className="flex-1">
                  <h3 className="mb-3 text-2xl font-bold text-purple-900 dark:text-purple-100">
                    Not For Profit
                  </h3>
                  <div className="space-y-3 text-purple-800 dark:text-purple-200">
                    <p>
                      We believe anybody should have friends. Find a Buddy is not for profit—we're here to invigorate community and help people build meaningful connections.
                    </p>
                    <p>
                      Our mission is simple: make it easier for people to find someone to connect with, to say "good morning" to, and to know they're not alone. Everyone deserves friendship, and we're committed to making that accessible to all.
                    </p>
                    <p className="font-medium">
                      Community over profit. Always.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Privacy & Trust Tile */}
            <div className="rounded-lg border-2 border-emerald-200 bg-emerald-50 p-8 dark:border-emerald-800 dark:bg-emerald-900/20">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-900/30">
                  <span className="text-2xl">🔒</span>
                </div>
                <div className="flex-1">
                  <h3 className="mb-3 text-2xl font-bold text-emerald-900 dark:text-emerald-100">
                    Your Privacy Matters
                  </h3>
                  <div className="space-y-3 text-emerald-800 dark:text-emerald-200">
                    <p className="text-lg font-semibold">
                      We are not selling your data or answers to the highest bidder.
                    </p>
                    <p>
                      Your privacy is sacred to us. We don't monetize your personal information, your questionnaire answers, or your conversations. Your data stays yours, and we use it only to help you find meaningful connections.
                    </p>
                    <p className="font-medium">
                      Your privacy. Your data. Always.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* The Friendship Formula Section */}
        <section className="border-t border-zinc-200 bg-white py-24 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-16 text-center">
              <h3 className="mb-4 text-3xl font-bold text-black dark:text-zinc-50">
                The Friendship Formula
              </h3>
              <p className="mx-auto max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
                Real friendships aren't built on algorithms alone. They require three essential ingredients.
              </p>
            </div>

            <div className="grid gap-8 md:grid-cols-3">
              {/* Proximity */}
              <div className="rounded-lg border-2 border-blue-200 bg-blue-50 p-8 dark:border-blue-800 dark:bg-blue-900/20">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900/30">
                  <span className="text-3xl">📍</span>
                </div>
                <h4 className="mb-3 text-2xl font-bold text-blue-900 dark:text-blue-100">
                  Proximity
                </h4>
                <p className="text-blue-800 dark:text-blue-200">
                  We match people who are close in distance. Real friendships happen when you can actually meet up, grab coffee, or share experiences together. Distance matters.
                </p>
              </div>

              {/* Time */}
              <div className="rounded-lg border-2 border-amber-200 bg-amber-50 p-8 dark:border-amber-800 dark:bg-amber-900/20">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-900/30">
                  <span className="text-3xl">⏰</span>
                </div>
                <h4 className="mb-3 text-2xl font-bold text-amber-900 dark:text-amber-100">
                  Time
                </h4>
                <p className="text-amber-800 dark:text-amber-200">
                  Friendships need time to build, not be disposable. We match you weekly, but the real magic happens when you invest in the same connection over time. Quality over quantity.
                </p>
              </div>

              {/* Intensity */}
              <div className="rounded-lg border-2 border-rose-200 bg-rose-50 p-8 dark:border-rose-800 dark:bg-rose-900/20">
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-900/30">
                  <span className="text-3xl">💪</span>
                </div>
                <h4 className="mb-3 text-2xl font-bold text-rose-900 dark:text-rose-100">
                  Intensity
                </h4>
                <p className="text-rose-800 dark:text-rose-200">
                  Friendships need to go through things. The daily "good morning" isn't just a greeting—it's a commitment that builds trust, shows up during hard times, and creates real bonds.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Solution Section */}
        <section className="border-t border-zinc-200 bg-zinc-50 py-24 dark:border-zinc-800 dark:bg-black">
          <div className="mx-auto max-w-7xl px-6">
            <div className="mb-16 text-center">
              <h3 className="mb-4 text-3xl font-bold text-black dark:text-zinc-50">
                We measure success by the number of friendships formed in real life.  We just want to get the ball rolling.
              </h3>
              <p className="mx-auto max-w-2xl text-lg text-zinc-600 dark:text-zinc-400">
                One commitment. One message. Every day.
              </p>
              <div className="mx-auto mt-6 max-w-xl rounded-lg border-2 border-green-300 bg-green-100 p-6 dark:border-green-700 dark:bg-green-900/30">
                <p className="text-xl font-semibold text-green-900 dark:text-green-100">
                  "Good Morning"
                </p>
                <p className="mt-2 text-green-700 dark:text-green-300">
                  That's it. That's the only commitment. No pressure to have long conversations or share your life story. Just a simple "good morning" to start someone's day—and yours.
                </p>
              </div>
            </div>

            <div className="grid gap-12 md:grid-cols-2">
              {/* Left: Benefits */}
              <div className="space-y-8">
                <div className="flex gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
                    <span className="text-2xl">👋</span>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xl font-semibold text-black dark:text-zinc-50">
                      Weekly Connections
                    </h4>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      Get matched with a new buddy every week. No pressure, no commitment—just a friendly connection.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
                    <span className="text-2xl">💬</span>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xl font-semibold text-black dark:text-zinc-50">
                      Meaningful Conversations
                    </h4>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      Connect with people who share your interests and values. Our matching algorithm finds compatible buddies.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
                    <span className="text-2xl">🌅</span>
                  </div>
                  <div>
                    <h4 className="mb-2 text-xl font-semibold text-black dark:text-zinc-50">
                      Just Say "Good Morning"
                    </h4>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      That's your only commitment. No long conversations, no pressure—just a simple daily message that lets someone know they're not alone.
                    </p>
                  </div>
                </div>
              </div>

              {/* Right: How It Works */}
              <div className="rounded-lg border-2 border-zinc-200 bg-white p-8 dark:border-zinc-700 dark:bg-zinc-900">
                <h4 className="mb-6 text-2xl font-semibold text-black dark:text-zinc-50">
                  How It Works
                </h4>
                <ol className="space-y-6">
                  <li className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-white font-semibold">
                      1
                    </span>
                    <div>
                      <h5 className="font-semibold text-black dark:text-zinc-50">Sign Up</h5>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Create your account in seconds with just your email
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-white font-semibold">
                      2
                    </span>
                    <div>
                      <h5 className="font-semibold text-black dark:text-zinc-50">Answer Questions</h5>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        Complete a short questionnaire about your interests and preferences
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-white font-semibold">
                      3
                    </span>
                    <div>
                      <h5 className="font-semibold text-black dark:text-zinc-50">Get Matched</h5>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        We'll find you a compatible buddy based on your answers
                      </p>
                    </div>
                  </li>
                  <li className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-green-600 text-white font-semibold">
                      4
                    </span>
                    <div>
                      <h5 className="font-semibold text-black dark:text-zinc-50">Say "Good Morning" Daily</h5>
                      <p className="text-sm text-zinc-600 dark:text-zinc-400">
                        That's your only commitment. New matches every Sunday, but the daily connection is what matters.
                      </p>
                    </div>
                  </li>
                </ol>
              </div>
            </div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="relative border-t border-zinc-200 bg-green-600 py-24 dark:border-zinc-800">
          {/* Subtle Good Morning Background */}
          <div className="absolute inset-0 opacity-10">
            <div className="grid h-full w-full grid-cols-3 gap-2 p-4">
              {[
                "Good Morning", "Buenos Días", "Bonjour", "Guten Morgen", "Buongiorno",
                "おはよう", "Bom Dia", "Доброе утро", "صباح الخير", "Selamat Pagi",
                "좋은 아침", "早上好", "God Morgon", "Goedemorgen", "Hyvää Huomenta",
              ].map((greeting, index) => (
                <div
                  key={index}
                  className="flex items-center justify-center text-xs font-medium text-white"
                >
                  {greeting}
                </div>
              ))}
            </div>
          </div>
          
          <div className="relative z-10 mx-auto max-w-4xl px-6 text-center">
            <h3 className="mb-6 text-4xl font-bold text-white">
              Ready to find your buddy?
            </h3>
            <p className="mb-4 text-xl text-green-100">
              Join thousands of people who are building meaningful connections, one week at a time.
            </p>
            <div className="mb-8 rounded-lg border-2 border-green-400 bg-green-500/20 p-4 backdrop-blur-sm">
              <p className="text-lg font-semibold text-white">
                ✨ Your only commitment: Say "Good Morning" every day
              </p>
            </div>
            <button
              onClick={() => router.push("/login")}
              className="rounded-full bg-white px-8 py-4 text-lg font-medium text-green-600 transition-colors hover:bg-zinc-100"
            >
              Get Started Free
            </button>
            <p className="mt-4 text-sm text-green-100">
              No credit card required • Takes less than 2 minutes
            </p>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-zinc-200 bg-white py-8 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="mx-auto max-w-7xl px-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
            <p>© 2025 Find a Buddy. Building connections, one week at a time.</p>
          </div>
        </footer>
      </main>
    </div>
  );
}
