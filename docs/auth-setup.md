# Authentication System Setup

This document describes the SMS-based authentication system that has been implemented for the BUDDY project.

## Overview

The authentication system uses AWS Cognito User Pool with SMS-based phone verification. It supports both web and mobile applications and automatically writes user data to the `raw/users/` bucket for processing.

## Architecture

### Components

1. **AWS Cognito User Pool** (`infra/auth.ts`)
   - Configured for phone number-based authentication
   - SMS MFA enabled
   - Auto-verifies phone numbers

2. **Auth Lambda Function** (`packages/functions/src/auth.ts`)
   - Handles authentication requests
   - Manages SMS code requests and verification
   - Writes user data to `raw/users/` bucket

3. **API Routes** (`packages/web/app/api/auth/`)
   - `/api/auth/request-code` - Request SMS verification code
   - `/api/auth/verify-code` - Verify SMS code and login
   - `/api/auth/user` - Get current user information

4. **Web UI** (`packages/web/app/login/page.tsx`)
   - Login page with phone number input
   - SMS code verification interface
   - Protected home page

5. **Users Schema** (`schemas/users-schema.json`)
   - Schema definition for user data in the raw data layer

## Setup Instructions

### 1. Install Dependencies

```bash
# Install Pulumi AWS provider (if not already installed)
npm install @pulumi/aws

# Install Cognito SDK in functions package
cd packages/functions
npm install @aws-sdk/client-cognito-identity-provider

# Install Lambda client in web package
cd ../web
npm install @aws-sdk/client-lambda
```

### 2. Configure SMS in AWS

For SMS to work, you need to:

1. **Request SMS Sandbox Removal** (for production):
   - Go to AWS SNS Console
   - Request production access for SMS
   - This allows sending SMS to any phone number

2. **Configure SNS IAM Role** (optional, for custom configuration):
   - Create an IAM role for Cognito to use SNS
   - Update `infra/auth.ts` with the role ARN in `smsConfiguration`

3. **Test with SMS Sandbox** (development):
   - In AWS Cognito Console, add your phone number to the SMS sandbox
   - This allows testing without production SMS access

### 3. Deploy Infrastructure

```bash
# Deploy the infrastructure
sst deploy
```

This will create:
- Cognito User Pool
- Cognito User Pool Client
- Auth Lambda Function
- API routes in Next.js app

### 4. Update Environment Variables

The auth function automatically gets:
- `USER_POOL_ID` - From the Cognito User Pool
- `CLIENT_ID` - From the Cognito User Pool Client

These are set via the `link` mechanism in SST.

## Usage

### Web Application

1. Navigate to `/login`
2. Enter phone number (with country code, e.g., +1234567890)
3. Receive SMS code
4. Enter code to complete login
5. User data is automatically written to `raw/users/` bucket

### Mobile Application

Use the same API endpoints:
- `POST /api/auth/request-code` with `{ phoneNumber: "+1234567890" }`
- `POST /api/auth/verify-code` with `{ phoneNumber, code, session }`
- `GET /api/auth/user` with `Authorization: Bearer <accessToken>` header

### User Data Flow

When a user successfully logs in:
1. User data is written to `raw/users/YYYY/MM/DD/userId_timestamp.json`
2. Data includes:
   - `user_id` - SHA256 hash of phone number (16 chars)
   - `phone_number` - User's phone number
   - `username` - Cognito username
   - `user_status` - User status in Cognito
   - `created_at` - Creation timestamp
   - `last_login_at` - Last login timestamp
   - `user_attributes` - All Cognito user attributes
   - `year`, `month`, `day` - Partition keys

3. The existing Glue job can be extended to process user data from `raw/users/` to the processed layer

## API Reference

### Request SMS Code

```typescript
POST /api/auth/request-code
Body: { phoneNumber: "+1234567890" }
Response: { success: true, session: "...", challengeName: "SMS_MFA" }
```

### Verify SMS Code

```typescript
POST /api/auth/verify-code
Body: { phoneNumber: "+1234567890", code: "123456", session: "..." }
Response: { 
  success: true, 
  accessToken: "...", 
  idToken: "...", 
  refreshToken: "..." 
}
```

### Get User

```typescript
GET /api/auth/user
Headers: { Authorization: "Bearer <accessToken>" }
Response: { success: true, user: { username: "...", attributes: {...} } }
```

## Security Considerations

1. **SMS Security**: SMS-based authentication has known vulnerabilities (SIM swapping, interception). Consider additional security measures for sensitive applications.

2. **Token Storage**: Currently, tokens are stored in `localStorage`. For production, consider:
   - Using httpOnly cookies
   - Implementing token refresh
   - Adding token expiration handling

3. **Rate Limiting**: Consider adding rate limiting to prevent abuse of SMS codes.

4. **Phone Number Validation**: The system normalizes phone numbers but doesn't validate format. Consider adding validation.

## Troubleshooting

### SMS Not Sending

1. Check AWS SNS Console for SMS delivery status
2. Verify phone number is in SMS sandbox (for development)
3. Check IAM permissions for Cognito to use SNS
4. Review CloudWatch logs for the auth Lambda function

### Authentication Failing

1. Check CloudWatch logs for the auth Lambda function
2. Verify `USER_POOL_ID` and `CLIENT_ID` environment variables
3. Ensure Cognito User Pool is configured correctly
4. Check that MFA is enabled and SMS is configured

### User Data Not Writing to Raw

1. Check S3 permissions for the auth Lambda function
2. Review CloudWatch logs for errors
3. Verify bucket name is correct in environment variables

## Next Steps

1. **Extend Glue Job**: Create a Glue job to process user data from `raw/users/` to processed/curated layers
2. **Add User Profile**: Allow users to update their profile information
3. **Token Refresh**: Implement automatic token refresh
4. **Session Management**: Add session management and logout functionality
5. **Analytics**: Process user login data for analytics

