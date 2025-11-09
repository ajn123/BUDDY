import { Handler } from "aws-lambda";
import { Resource } from "sst";
import { S3Client, GetObjectCommand, PutObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { createHash } from "crypto";

const s3Client = new S3Client({});

interface QuestionnaireResponse {
  user_id: string;
  email: string;
  responses: string; // JSON string
  completed_at: string;
  year: number;
  month: number;
  day: number;
}

interface ParsedResponses {
  interests?: string[];
  personality?: string;
  communication?: string;
  goals?: string[];
  availability?: string;
  timezone?: string;
}

/**
 * Calculate compatibility score between two users based on questionnaire responses
 */
function calculateMatchScore(
  responses1: ParsedResponses,
  responses2: ParsedResponses
): number {
  let score = 0;
  let maxScore = 0;

  // Interests matching (40% weight)
  if (responses1.interests && responses2.interests) {
    const commonInterests = responses1.interests.filter((interest) =>
      responses2.interests!.includes(interest)
    );
    const totalInterests = new Set([
      ...responses1.interests,
      ...responses2.interests,
    ]).size;
    const interestScore = totalInterests > 0 
      ? (commonInterests.length / totalInterests) * 40 
      : 0;
    score += interestScore;
    maxScore += 40;
  }

  // Personality matching (20% weight)
  if (responses1.personality && responses2.personality) {
    if (responses1.personality === responses2.personality) {
      score += 20; // Same personality type
    } else if (
      (responses1.personality === "Introverted" && responses2.personality === "Extroverted") ||
      (responses1.personality === "Extroverted" && responses2.personality === "Introverted")
    ) {
      score += 10; // Opposites can work well
    } else {
      score += 15; // One is ambivert
    }
    maxScore += 20;
  }

  // Communication preference (15% weight)
  if (responses1.communication && responses2.communication) {
    if (responses1.communication === responses2.communication) {
      score += 15;
    } else {
      // Partial match for similar preferences
      const comm1 = responses1.communication;
      const comm2 = responses2.communication;
      if (
        (comm1 === "Daily" && comm2 === "A few times a week") ||
        (comm1 === "A few times a week" && comm2 === "Daily") ||
        (comm1 === "A few times a week" && comm2 === "Once a week") ||
        (comm1 === "Once a week" && comm2 === "A few times a week")
      ) {
        score += 10;
      } else {
        score += 5;
      }
    }
    maxScore += 15;
  }

  // Goals matching (15% weight)
  if (responses1.goals && responses2.goals) {
    const commonGoals = responses1.goals.filter((goal) =>
      responses2.goals!.includes(goal)
    );
    const totalGoals = new Set([...responses1.goals, ...responses2.goals]).size;
    const goalScore = totalGoals > 0 
      ? (commonGoals.length / totalGoals) * 15 
      : 0;
    score += goalScore;
    maxScore += 15;
  }

  // Timezone matching (10% weight)
  if (responses1.timezone && responses2.timezone) {
    if (responses1.timezone === responses2.timezone) {
      score += 10;
    } else if (
      responses1.timezone === "Other/International" ||
      responses2.timezone === "Other/International"
    ) {
      score += 5; // Unknown match
    } else {
      // Check if timezones are adjacent (e.g., EST and CST)
      const timezones = ["EST", "CST", "MST", "PST"];
      const index1 = timezones.indexOf(responses1.timezone);
      const index2 = timezones.indexOf(responses2.timezone);
      if (index1 !== -1 && index2 !== -1 && Math.abs(index1 - index2) === 1) {
        score += 7; // Adjacent timezones
      } else {
        score += 3; // Different timezones
      }
    }
    maxScore += 10;
  }

  // Normalize to 0-100 scale
  return maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
}

/**
 * Find the best match for a user from available users
 */
async function findBestMatch(
  userId: string,
  userResponses: ParsedResponses,
  availableUsers: Array<{ userId: string; email: string; responses: ParsedResponses }>
): Promise<{ userId: string; email: string; score: number } | null> {
  let bestMatch: { userId: string; email: string; score: number } | null = null;
  let bestScore = 0;

  for (const user of availableUsers) {
    if (user.userId === userId) continue; // Skip self

    const score = calculateMatchScore(userResponses, user.responses);
    if (score > bestScore) {
      bestScore = score;
      bestMatch = {
        userId: user.userId,
        email: user.email,
        score,
      };
    }
  }

  return bestMatch && bestScore >= 50 ? bestMatch : null; // Minimum 50% match
}

/**
 * Get all questionnaire responses from S3
 */
async function getAllQuestionnaireResponses(): Promise<
  Array<{ userId: string; email: string; responses: ParsedResponses }>
> {
  const bucketName = Resource.BUDDYBucket.name;
  const prefix = "raw/questionnaire/";
  const users: Array<{ userId: string; email: string; responses: ParsedResponses }> = [];

  // List all questionnaire files
  let continuationToken: string | undefined;
  do {
    const listResponse = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      })
    );

    if (listResponse.Contents) {
      for (const object of listResponse.Contents) {
        if (!object.Key) continue;

        try {
          const getResponse = await s3Client.send(
            new GetObjectCommand({
              Bucket: bucketName,
              Key: object.Key,
            })
          );

          const body = await getResponse.Body?.transformToString();
          if (!body) continue;

          const data: QuestionnaireResponse = JSON.parse(body);
          const responses: ParsedResponses = JSON.parse(data.responses);

          users.push({
            userId: data.user_id,
            email: data.email,
            responses,
          });
        } catch (error) {
          console.error(`Error reading ${object.Key}:`, error);
        }
      }
    }

    continuationToken = listResponse.NextContinuationToken;
  } while (continuationToken);

  return users;
}

/**
 * Check if user already has an active match
 */
async function hasActiveMatch(userId: string): Promise<boolean> {
  const bucketName = Resource.BUDDYBucket.name;
  const prefix = "raw/matches/";
  
  try {
    const listResponse = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: prefix,
      })
    );

    if (listResponse.Contents) {
      for (const object of listResponse.Contents) {
        if (!object.Key) continue;

        try {
          const getResponse = await s3Client.send(
            new GetObjectCommand({
              Bucket: bucketName,
              Key: object.Key,
            })
          );

          const body = await getResponse.Body?.transformToString();
          if (!body) continue;

          const match = JSON.parse(body);
          const weekEnd = new Date(match.week_end);
          const now = new Date();

          // Check if match is active (not expired)
          if (
            (match.user1_id === userId || match.user2_id === userId) &&
            match.status === "active" &&
            weekEnd > now
          ) {
            return true;
          }
        } catch (error) {
          console.error(`Error reading match ${object.Key}:`, error);
        }
      }
    }
  } catch (error) {
    console.error("Error checking active matches:", error);
  }

  return false;
}

/**
 * Create a buddy match
 */
async function createMatch(
  user1Id: string,
  user1Email: string,
  user2Id: string,
  user2Email: string,
  score: number
): Promise<void> {
  const bucketName = Resource.BUDDYBucket.name;
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Start of week (Sunday)
  weekStart.setHours(0, 0, 0, 0);

  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7); // End of week

  const matchId = createHash("sha256")
    .update(`${user1Id}_${user2Id}_${weekStart.getTime()}`)
    .digest("hex")
    .substring(0, 16);

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  const matchData = {
    match_id: matchId,
    user1_id: user1Id,
    user2_id: user2Id,
    user1_email: user1Email,
    user2_email: user2Email,
    match_score: score,
    week_start: weekStart.toISOString(),
    week_end: weekEnd.toISOString(),
    status: "active",
    created_at: now.toISOString(),
    year,
    month: parseInt(month),
    day: parseInt(day),
  };

  const key = `raw/matches/${year}/${month}/${day}/${matchId}.json`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: JSON.stringify(matchData, null, 2),
      ContentType: "application/json",
    })
  );

  console.log(`Created match ${matchId} between ${user1Email} and ${user2Email} with score ${score}`);
}

export const handler: Handler<any> = async (event) => {
  try {
    console.log("Matching handler triggered:", JSON.stringify(event, null, 2));

    // Get the user ID from the event (triggered by questionnaire submission)
    const userId = event.userId || event.user_id;
    if (!userId) {
      throw new Error("User ID is required");
    }

    // Check if user already has an active match
    const hasMatch = await hasActiveMatch(userId);
    if (hasMatch) {
      console.log(`User ${userId} already has an active match`);
      return {
        statusCode: 200,
        body: JSON.stringify({
          success: true,
          message: "User already has an active match",
        }),
      };
    }

    // Get all questionnaire responses
    const allUsers = await getAllQuestionnaireResponses();
    
    // Find the current user's responses
    const currentUser = allUsers.find((u) => u.userId === userId);
    if (!currentUser) {
      throw new Error("User questionnaire not found");
    }

    // Filter out users who already have active matches
    const availableUsers = [];
    for (const user of allUsers) {
      if (user.userId === userId) continue;
      const hasActive = await hasActiveMatch(user.userId);
      if (!hasActive) {
        availableUsers.push(user);
      }
    }

    if (availableUsers.length === 0) {
      console.log("No available users for matching");
      return {
        statusCode: 200,
        body: JSON.stringify({
          success: true,
          message: "No available users for matching at this time",
        }),
      };
    }

    // Find best match
    const match = await findBestMatch(
      userId,
      currentUser.responses,
      availableUsers
    );

    if (!match) {
      console.log(`No suitable match found for user ${userId}`);
      return {
        statusCode: 200,
        body: JSON.stringify({
          success: true,
          message: "No suitable match found. Please check back later.",
        }),
      };
    }

    // Create the match
    await createMatch(
      userId,
      currentUser.email,
      match.userId,
      match.email,
      match.score
    );

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        match: {
          matchId: match.userId,
          email: match.email,
          score: match.score,
        },
      }),
    };
  } catch (error: any) {
    console.error("Matching error:", error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: error.message || "Failed to find match",
      }),
    };
  }
};

