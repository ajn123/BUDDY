/**
 * TypeScript interfaces for database tables
 * AUTO-GENERATED from schema JSON files
 * DO NOT EDIT MANUALLY - Run: npm run generate-types
 * 
 * Generated at: 2025-11-09T19:29:40.586Z
 * 
 * Note: Auto-generated fields (id, timestamps, partitions) are optional.
 * When inserting, you only need to provide the fields you want to set.
 */


/**
 * stores answer data
 * Auto-generated fields (id, timestamps, partitions) are optional
 */
export interface Answers {
  id?: string; // Unique answer ID
  question_id?: string | null; // Question ID this answer belongs to
  user_id: string; // User who provided the answer
  answer_text?: string | null; // The answer text
  answer_value?: number | null; // Numeric answer value if applicable
  created_at?: Date; // When the answer was created
  year?: number; // Partition: year
  month?: number; // Partition: month
  day?: number; // Partition: day
}


/**
 * Buddy pairings and match information
 * Auto-generated fields (id, timestamps, partitions) are optional
 */
export interface BuddyMatches {
  id?: string; // Unique match ID
  user1_id: string; // First user's ID
  user2_id: string; // Second user's ID
  user1_email: string; // First user's email
  user2_email: string; // Second user's email
  match_score?: number | null; // Compatibility score (0-100)
  week_start: Date; // Start of the week for this match
  week_end: Date; // End of the week for this match
  status: string; // Match status: active, completed, cancelled
  created_at?: Date; // When match was created
  year?: number; // Partition: year
  month?: number; // Partition: month
  day?: number; // Partition: day
}


/**
 * Processed questions data in Parquet format
 * Auto-generated fields (id, timestamps, partitions) are optional
 */
export interface Questions {
  id?: string; // Unique question ID (SHA256 hash of question text, 16 chars)
  question: string; // Question text
  answer?: string | null; // Answer text
  source_file?: string | null; // Source file path
  created_at?: Date | null; // Creation timestamp
  processed_at?: Date | null; // Processing timestamp
  processed_by?: string | null; // Processing job name
  status?: string | null; // Processing status
  year?: number | null; // Partition: year
  month?: number | null; // Partition: month
  day?: number | null; // Partition: day
}


/**
 * Survey questions data in Parquet format
 * Auto-generated fields (id, timestamps, partitions) are optional
 */
export interface SurveyQuestions {
  id?: string; // SHA256 hash of the question (16 chars)
  question: string; // The survey question text (max 500 chars)
  source_file?: string | null; // S3 key of the original raw file
  processed_at?: Date | null; // Processing timestamp in milliseconds
  processed_by?: string | null; // Name of the processing function/service
  status?: string | null; // Processing status (e.g., 'processed', 'failed')
  year?: number | null; // Partition: year
  month?: number | null; // Partition: month (1-12)
  day?: number | null; // Partition: day (1-31)
}


/**
 * User authentication and profile data in Parquet format
 * Auto-generated fields (id, timestamps, partitions) are optional
 */
export interface Users {
  id?: string; // Unique user ID (SHA256 hash of email, 16 chars)
  email: string; // User's email address
  username?: string | null; // Cognito username
  user_status?: string | null; // User status in Cognito (CONFIRMED, UNCONFIRMED, etc.)
  is_admin: boolean; // Whether the user is an admin
  created_at?: Date; // User creation timestamp
  last_login_at?: Date | null; // Last login timestamp
  name?: string | null; // User's name (from user_attributes)
  year?: number; // Partition: year
  month?: number; // Partition: month
  day?: number; // Partition: day
}


/**
 * Table name to type mapping
 */
export type TableTypes = {
  answers: Answers;
  buddy_matches: BuddyMatches;
  questions: Questions;
  survey_questions: SurveyQuestions;
  users: Users;
};

/**
 * Table name to insert type mapping
 * Same as TableTypes - auto-generated fields are already optional
 */
export type TableInsertTypes = TableTypes;

/**
 * Get the TypeScript type for a table
 */
export type TableType<T extends keyof TableTypes> = TableTypes[T];

/**
 * Get the TypeScript insert type for a table
 * Same as TableType since auto-generated fields are optional
 */
export type TableInsertType<T extends keyof TableInsertTypes> = TableInsertTypes[T];
