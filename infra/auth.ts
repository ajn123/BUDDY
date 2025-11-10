import { bucket } from "./storage";
/// <reference types="@pulumi/aws" />

/**
 * Authentication Infrastructure
 * 
 * Uses AWS Cognito User Pool with email-based OTP (One-Time Password) authentication.
 * Supports both web and mobile applications.
 * 
 * OTP verification is handled automatically by Cognito via SES.
 * Uses the find-a-buddy.com SES identity for sending emails.
 */

// IAM role for Cognito to send emails via SES
// Cognito will use this role when emailSendingAccount is set to "DEVELOPER"
// @ts-ignore - aws is available globally in SST/Pulumi context
export const cognitoEmailRole = new aws.iam.Role("CognitoEmailRole", {
  assumeRolePolicy: JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Principal: {
          Service: "cognito-idp.amazonaws.com",
        },
        Action: "sts:AssumeRole",
      },
    ],
  }),
});

// Get current AWS account ID and region for constructing ARNs
const current = aws.getCallerIdentityOutput({});
const region = aws.getRegionOutput({});

// Policy to allow sending emails via SES using the find-a-buddy.com identity
new aws.iam.RolePolicy("CognitoEmailPolicy", {
  role: cognitoEmailRole.name,
  policy: JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Effect: "Allow",
        Action: [
          "ses:SendEmail",
          "ses:SendRawEmail",
        ],
        Resource: "*", // SES doesn't support resource-level permissions for SendEmail
      },
    ],
  }),
});

export const userPool = new aws.cognito.UserPool("BUDDYUserPool", {
  usernameAttributes: ["email"],
  autoVerifiedAttributes: ["email"],
  passwordPolicy: {
    minimumLength: 8,
    requireLowercase: true,
    requireNumbers: true,
    requireSymbols: true,
    requireUppercase: true,
  },
  accountRecoverySetting: {
    recoveryMechanisms: [
      {
        name: "verified_email",
        priority: 1,
      },
    ],
  },
  // Email OTP message template
  verificationMessageTemplate: {
    emailSubject: "Your login code",
    emailMessage: "Your login code is {####}",
  },
  // Configure SES for email sending using find-a-buddy.com identity
  emailConfiguration: {
    emailSendingAccount: "DEVELOPER", // Use SES instead of Cognito's default
    fromEmailAddress: "noreply@find-a-buddy.com",
    replyToEmailAddress: "noreply@find-a-buddy.com",
    // Construct the SES identity ARN: arn:aws:ses:region:account:identity/domain
    sourceArn: region.name.apply(reg => 
      current.accountId.apply(accountId => 
        `arn:aws:ses:${reg}:${accountId}:identity/find-a-buddy.com`
      )
    ),
    // Note: After deployment, you may need to manually set the IAM role in Cognito Console:
    // Cognito User Pool → Sign-in experience → Email → Edit → IAM role: select cognitoEmailRole
    // Or Cognito will auto-discover roles with the correct trust policy
  },
}, {
  // Ensure the role is created before the user pool
  dependsOn: [cognitoEmailRole],
});

// Create user pool client for web and mobile apps
export const userPoolClient = new aws.cognito.UserPoolClient("BUDDYUserPoolClient", {
  userPoolId: userPool.id,
  generateSecret: false, // Public client for web/mobile
  explicitAuthFlows: [
    "ALLOW_USER_AUTH", // Required for OTP authentication (login)
    "ALLOW_USER_PASSWORD_AUTH", // Required for signup confirmation (authenticate after ConfirmSignUp)
    "ALLOW_REFRESH_TOKEN_AUTH",
  ],
  // Token expiration settings for infinite sessions
  // These values work with the User Pool token validity units
  accessTokenValidity: 24, // 24 hours (maximum)
  idTokenValidity: 1, // 1 hour (maximum)
  refreshTokenValidity: 3650, // ~10 years (maximum) - enables "infinite" sessions
});

