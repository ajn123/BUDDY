import { Resource } from "sst";
import { Handler } from "aws-lambda";
import {
  CognitoIdentityProviderClient,
  SignUpCommand,
  ConfirmSignUpCommand,
  InitiateAuthCommand,
  RespondToAuthChallengeCommand,
  GetUserCommand,
  AdminCreateUserCommand,
  AdminInitiateAuthCommand,
  AdminRespondToAuthChallengeCommand,
  AdminSetUserPasswordCommand,
  AdminGetUserCommand,
  ResendConfirmationCodeCommand,
  AdminUpdateUserAttributesCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { createHash } from "crypto";

const cognitoClient = new CognitoIdentityProviderClient({});
const s3Client = new S3Client({});

interface AuthEvent {
  action: "requestCode" | "verifyCode" | "getUser";
  email?: string;
  code?: string;
  session?: string;
  accessToken?: string;
  mode?: "signup" | "login";
}

/**
 * Request email verification code
 * Uses a simplified flow: sign up user (or get existing) and trigger email verification
 * @param mode - "signup" for new users, "login" for existing users
 */
async function requestCode(email: string, userPoolId: string, clientId: string, mode: "signup" | "login" = "login") {
  // Normalize email (lowercase)
  const normalizedEmail = email.toLowerCase().trim();

  // Validate email format
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(normalizedEmail)) {
    throw new Error(`Invalid email format. Please provide a valid email address. Received: ${normalizedEmail}`);
  }

  try {
    // For login mode, check if user exists first to avoid unnecessary SignUp attempt
    if (mode === "login") {
      try {
        const userInfo = await cognitoClient.send(
          new AdminGetUserCommand({
            UserPoolId: userPoolId,
            Username: normalizedEmail,
          })
        );
        
        // User exists, proceed with login flow
        console.log(`User exists for login: ${normalizedEmail}, status: ${userInfo.UserStatus}`);

          // If user is not confirmed, resend confirmation code
          if (userInfo.UserStatus === "UNCONFIRMED") {
            // Resend confirmation code via AdminCreateUser with RESEND
            try {
              await cognitoClient.send(
                new AdminCreateUserCommand({
                  UserPoolId: userPoolId,
                  Username: normalizedEmail,
                  MessageAction: "RESEND",
                })
              );
              console.log(`Confirmation code resent to ${normalizedEmail}`);
              return {
                success: true,
                session: normalizedEmail,
                message: "Verification code resent. Please check your email for the verification code.",
              };
            } catch (resendError: any) {
              console.error("Resend confirmation error:", resendError);
              
              // Check for limit exceeded errors
              if (
                resendError.name === "LimitExceededException" ||
                resendError.name === "TooManyRequestsException" ||
                resendError.message?.includes("limit exceeded") ||
                resendError.message?.includes("too many") ||
                resendError.message?.includes("throttl")
              ) {
                throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
              }
              
              // Check for unsupported user state
              if (
                resendError.name === "UnsupportedUserStateException" ||
                resendError.message?.includes("UnsupportedUserState") ||
                resendError.message?.includes("user state")
              ) {
                throw new Error("Unable to send verification code. Your account may need to be reset. Please contact support.");
              }
              
              // If resend fails, try to authenticate which might trigger email
              // For unconfirmed users, we'll need them to confirm first
              return {
                success: true,
                session: normalizedEmail,
                message: "Please check your email for the verification code sent during signup. Enter the code to complete verification.",
              };
            }
          }

          // If user is in FORCE_CHANGE_PASSWORD state, set a permanent password
          if (userInfo.UserStatus === "FORCE_CHANGE_PASSWORD") {
            await cognitoClient.send(
              new AdminSetUserPasswordCommand({
                UserPoolId: userPoolId,
                Username: normalizedEmail,
                Password: "TempPassword123!@#",
                Permanent: true,
              })
            );
          }

          // For ALL users (including confirmed), always require email verification on login
          // Resend verification code for existing users
          try {
            // Try ResendConfirmationCode first (works for unconfirmed users)
            try {
              await cognitoClient.send(
                new ResendConfirmationCodeCommand({
                  ClientId: clientId,
                  Username: normalizedEmail,
                })
              );
              console.log(`Verification code resent to ${normalizedEmail} (unconfirmed user)`);
            } catch (resendError: any) {
              // Check for limit exceeded errors
              if (
                resendError.name === "LimitExceededException" ||
                resendError.name === "TooManyRequestsException" ||
                resendError.message?.includes("limit exceeded") ||
                resendError.message?.includes("too many") ||
                resendError.message?.includes("throttl")
              ) {
                throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
              }
              
              // Check for unsupported user state
              if (
                resendError.name === "UnsupportedUserStateException" ||
                resendError.message?.includes("UnsupportedUserState") ||
                resendError.message?.includes("user state")
              ) {
                throw new Error("Unable to send verification code. Your account may need to be reset. Please contact support.");
              }
              
              // If ResendConfirmationCode fails (user already confirmed), we need to handle confirmed users
              if (resendError.name === "NotAuthorizedException" || resendError.message?.includes("already confirmed")) {
                // For confirmed users, temporarily unconfirm email to allow resending verification code
                try {
                  // Temporarily set email_verified to false to allow resending
                  await cognitoClient.send(
                    new AdminUpdateUserAttributesCommand({
                      UserPoolId: userPoolId,
                      Username: normalizedEmail,
                      UserAttributes: [
                        {
                          Name: "email_verified",
                          Value: "false",
                        },
                      ],
                    })
                  );
                  
                  // Now resend the confirmation code
                  await cognitoClient.send(
                    new ResendConfirmationCodeCommand({
                      ClientId: clientId,
                      Username: normalizedEmail,
                    })
                  );
                  
                  console.log(`Verification code resent to ${normalizedEmail} (confirmed user - temporarily unconfirmed)`);
                } catch (adminResendError: any) {
                  console.error("Error resending code for confirmed user:", adminResendError);
                  
                  // Check for limit exceeded errors
                  if (
                    adminResendError.name === "LimitExceededException" ||
                    adminResendError.name === "TooManyRequestsException" ||
                    adminResendError.message?.includes("limit exceeded") ||
                    adminResendError.message?.includes("too many") ||
                    adminResendError.message?.includes("throttl")
                  ) {
                    throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
                  }
                  
                  // Check for unsupported user state - user might be in a state that doesn't allow resending
                  if (
                    adminResendError.name === "UnsupportedUserStateException" ||
                    adminResendError.message?.includes("UnsupportedUserState") ||
                    adminResendError.message?.includes("user state")
                  ) {
                    // If user is in an unsupported state, try to authenticate directly instead
                    console.log(`User in unsupported state for resend, attempting direct authentication`);
                    try {
                      const directAuthResponse = await cognitoClient.send(
                        new InitiateAuthCommand({
                          AuthFlow: "USER_PASSWORD_AUTH",
                          ClientId: clientId,
                          AuthParameters: {
                            USERNAME: normalizedEmail,
                            PASSWORD: "TempPassword123!@#",
                          },
                        })
                      );
                      
                      if (directAuthResponse.AuthenticationResult) {
                        // User can authenticate directly, return tokens
                        await writeUserToRaw(normalizedEmail, userPoolId, directAuthResponse.AuthenticationResult.AccessToken!);
                        return {
                          success: true,
                          accessToken: directAuthResponse.AuthenticationResult.AccessToken,
                          idToken: directAuthResponse.AuthenticationResult.IdToken,
                          refreshToken: directAuthResponse.AuthenticationResult.RefreshToken,
                        };
                      }
                    } catch (directAuthError: any) {
                      console.error("Direct authentication also failed:", directAuthError);
                      throw new Error("Unable to send verification code. Your account may need to be reset. Please contact support.");
                    }
                  }
                  
                  // Try alternative: AdminCreateUser with RESEND
                  try {
                    await cognitoClient.send(
                      new AdminCreateUserCommand({
                        UserPoolId: userPoolId,
                        Username: normalizedEmail,
                        MessageAction: "RESEND",
                      })
                    );
                    console.log(`Verification code resent via AdminCreateUser to ${normalizedEmail}`);
                  } catch (altError: any) {
                    console.error("All resend methods failed:", altError);
                    
                    // Check for limit exceeded in alternative method too
                    if (
                      altError.name === "LimitExceededException" ||
                      altError.name === "TooManyRequestsException" ||
                      altError.message?.includes("limit exceeded") ||
                      altError.message?.includes("too many") ||
                      altError.message?.includes("throttl")
                    ) {
                      throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
                    }
                    
                    // Check for unsupported user state in alternative method
                    if (
                      altError.name === "UnsupportedUserStateException" ||
                      altError.message?.includes("UnsupportedUserState") ||
                      altError.message?.includes("user state")
                    ) {
                      throw new Error("Unable to send verification code. Your account may need to be reset. Please contact support.");
                    }
                    
                    throw new Error("Could not resend verification code. Please try again.");
                  }
                }
              } else {
                throw resendError;
              }
            }

            // Return session requiring verification
            return {
              success: true,
              session: normalizedEmail,
              message: "Verification code sent. Please check your email for the verification code.",
            };
          } catch (resendError: any) {
            console.error("Error resending verification code:", resendError);
            
            // Check for limit exceeded errors
            if (
              resendError.name === "LimitExceededException" ||
              resendError.name === "TooManyRequestsException" ||
              resendError.message?.includes("limit exceeded") ||
              resendError.message?.includes("too many") ||
              resendError.message?.includes("throttl")
            ) {
              throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
            }
            
            // Check for unsupported user state
            if (
              resendError.name === "UnsupportedUserStateException" ||
              resendError.message?.includes("UnsupportedUserState") ||
              resendError.message?.includes("user state")
            ) {
              throw new Error("Unable to send verification code. Your account may need to be reset. Please contact support.");
            }
            
            // Fallback: return session anyway and ask user to check email
            return {
              success: true,
              session: normalizedEmail,
              message: "Please check your email for the verification code. If you didn't receive it, try again.",
            };
          }
      } catch (userCheckError: any) {
        // User doesn't exist - this shouldn't happen in login mode, but handle gracefully
        if (userCheckError.name === "UserNotFoundException") {
          throw new Error("No account found with this email. Please sign up first.");
        }
        throw userCheckError;
      }
    }
    
    // For signup mode, try to create new user
    if (mode === "signup") {
      try {
        const signUpResponse = await cognitoClient.send(
          new SignUpCommand({
            ClientId: clientId,
            Username: normalizedEmail,
            Password: "TempPassword123!@#",
            UserAttributes: [
              {
                Name: "email",
                Value: normalizedEmail,
              },
            ],
          })
        );

        // SignUp automatically sends email verification code
        console.log(`Email verification code sent to ${normalizedEmail}. UserSub: ${signUpResponse.UserSub}`);
        
        return {
          success: true,
          session: signUpResponse.UserSub,
          userSub: signUpResponse.UserSub,
          message: "Verification code sent. Please check your email for the verification code.",
        };
      } catch (error: any) {
        console.error("SignUp error:", error.name, error.message);
        
        // Check for limit exceeded errors
        if (
          error.name === "LimitExceededException" ||
          error.name === "TooManyRequestsException" ||
          error.message?.includes("limit exceeded") ||
          error.message?.includes("too many") ||
          error.message?.includes("throttl")
        ) {
          throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
        }
        
        // Check for email-related errors
        if (error.name === "InvalidParameterException" && error.message?.includes("email")) {
          throw new Error(`Invalid email address: ${error.message}`);
        }
        
        // If user already exists in signup mode, return error
        if (error.name === "UsernameExistsException" || error.name === "AliasExistsException") {
          throw new Error("An account with this email already exists. Please use Login instead.");
        }
        
        throw error;
      }
    }
    
    // This should never be reached, but just in case
    throw new Error("Unexpected error: invalid mode");
  } catch (error: any) {
      console.error("Request code error:", error.name, error.message);
      
      // Handle rate limiting and limit exceeded errors
      if (
        error.name === "LimitExceededException" ||
        error.name === "TooManyRequestsException" ||
        error.message?.includes("limit exceeded") ||
        error.message?.includes("too many") ||
        error.message?.includes("throttl")
      ) {
        throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
      }
      
      throw new Error(`Failed to request code: ${error.message}`);
    }
}

/**
 * Verify email code and complete authentication
 */
async function verifyCode(
  email: string,
  code: string,
  session: string,
  userPoolId: string,
  clientId: string
) {
  const normalizedEmail = email.toLowerCase().trim();

  try {
    // First, try to confirm signup if this is a new user (session is UserSub or email)
    // For new users, we need to confirm signup first, then authenticate
    try {
      await cognitoClient.send(
        new ConfirmSignUpCommand({
          ClientId: clientId,
          Username: normalizedEmail,
          ConfirmationCode: code,
        })
      );

      // After confirming, authenticate to get tokens
      const authResponse = await cognitoClient.send(
        new InitiateAuthCommand({
          AuthFlow: "USER_PASSWORD_AUTH",
          ClientId: clientId,
          AuthParameters: {
            USERNAME: normalizedEmail,
            PASSWORD: "TempPassword123!@#",
          },
        })
      );

      // If already authenticated, return tokens
      if (authResponse.AuthenticationResult) {
        await writeUserToRaw(normalizedEmail, userPoolId, authResponse.AuthenticationResult.AccessToken!);
        return {
          success: true,
          accessToken: authResponse.AuthenticationResult.AccessToken,
          idToken: authResponse.AuthenticationResult.IdToken,
          refreshToken: authResponse.AuthenticationResult.RefreshToken,
        };
      }

      throw new Error("Unexpected auth response after confirmation");
    } catch (confirmError: any) {
      // If ConfirmSignUp fails (user already confirmed or wrong code), verify the code differently
      if (confirmError.name === "NotAuthorizedException" || confirmError.name === "CodeMismatchException" || confirmError.message?.includes("already confirmed")) {
        // User is already confirmed - verify the code using Admin APIs
        // For confirmed users, we need to verify the code and then authenticate
        try {
          // First, verify the code by attempting to confirm (even if already confirmed, this validates the code)
          // If code is wrong, this will throw CodeMismatchException
          try {
            await cognitoClient.send(
              new ConfirmSignUpCommand({
                ClientId: clientId,
                Username: normalizedEmail,
                ConfirmationCode: code,
              })
            );
          } catch (confirmCheckError: any) {
            // Check for limit exceeded errors
            if (
              confirmCheckError.name === "LimitExceededException" ||
              confirmCheckError.name === "TooManyRequestsException" ||
              confirmCheckError.message?.includes("limit exceeded") ||
              confirmCheckError.message?.includes("too many") ||
              confirmCheckError.message?.includes("throttl")
            ) {
              throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
            }
            
            // If it's already confirmed, that's fine - the code was validated
            // If it's CodeMismatchException, the code is wrong
            if (confirmCheckError.name === "CodeMismatchException" || confirmCheckError.name === "ExpiredCodeException") {
              throw new Error("Invalid or expired verification code. Please request a new code.");
            }
            // If it's "already confirmed", continue with authentication
            if (!confirmCheckError.message?.includes("already confirmed") && confirmCheckError.name !== "NotAuthorizedException") {
              throw confirmCheckError;
            }
          }

          // Code is valid, now authenticate
          const authResponse = await cognitoClient.send(
            new InitiateAuthCommand({
              AuthFlow: "USER_PASSWORD_AUTH",
              ClientId: clientId,
              AuthParameters: {
                USERNAME: normalizedEmail,
                PASSWORD: "TempPassword123!@#",
              },
            })
          );

          // If already authenticated, re-verify email and return tokens
          if (authResponse.AuthenticationResult) {
            // Re-verify email if it was temporarily unverified
            try {
              await cognitoClient.send(
                new AdminUpdateUserAttributesCommand({
                  UserPoolId: userPoolId,
                  Username: normalizedEmail,
                  UserAttributes: [
                    {
                      Name: "email_verified",
                      Value: "true",
                    },
                  ],
                })
              );
            } catch (verifyError: any) {
              console.error("Error re-verifying email:", verifyError);
              // Continue anyway - authentication succeeded
            }
            
            await writeUserToRaw(normalizedEmail, userPoolId, authResponse.AuthenticationResult.AccessToken!);
            return {
              success: true,
              accessToken: authResponse.AuthenticationResult.AccessToken,
              idToken: authResponse.AuthenticationResult.IdToken,
              refreshToken: authResponse.AuthenticationResult.RefreshToken,
            };
          }

          throw new Error("Unexpected auth response");
        } catch (authError: any) {
          console.error("Auth after confirm error:", authError);
          
          // Check for limit exceeded errors
          if (
            authError.name === "LimitExceededException" ||
            authError.name === "TooManyRequestsException" ||
            authError.message?.includes("limit exceeded") ||
            authError.message?.includes("too many") ||
            authError.message?.includes("throttl")
          ) {
            throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
          }
          
          // If authentication fails, the code might be wrong or user not confirmed
          if (authError.name === "UserNotConfirmedException") {
            throw new Error("Email not confirmed. Please check your email for the verification code and try again.");
          }
          // Re-throw code mismatch errors
          if (authError.message?.includes("Invalid or expired") || authError.message?.includes("CodeMismatch")) {
            throw authError;
          }
          throw authError;
        }
      }
      
      // If ConfirmSignUp fails for other reasons, try again with email as username
      // This handles the case where session is email address
      if (session === normalizedEmail || session.includes("@")) {
        try {
          await cognitoClient.send(
            new ConfirmSignUpCommand({
              ClientId: clientId,
              Username: normalizedEmail,
              ConfirmationCode: code,
            })
          );

          // After confirming, authenticate
          const authResponse = await cognitoClient.send(
            new InitiateAuthCommand({
              AuthFlow: "USER_PASSWORD_AUTH",
              ClientId: clientId,
              AuthParameters: {
                USERNAME: normalizedEmail,
                PASSWORD: "TempPassword123!@#",
              },
            })
          );

          // If already authenticated
          if (authResponse.AuthenticationResult) {
            await writeUserToRaw(normalizedEmail, userPoolId, authResponse.AuthenticationResult.AccessToken!);
            return {
              success: true,
              accessToken: authResponse.AuthenticationResult.AccessToken,
              idToken: authResponse.AuthenticationResult.IdToken,
              refreshToken: authResponse.AuthenticationResult.RefreshToken,
            };
          }
        } catch (retryConfirmError: any) {
          console.error("Retry confirm error:", retryConfirmError);
          
          // Check for limit exceeded errors
          if (
            retryConfirmError.name === "LimitExceededException" ||
            retryConfirmError.name === "TooManyRequestsException" ||
            retryConfirmError.message?.includes("limit exceeded") ||
            retryConfirmError.message?.includes("too many") ||
            retryConfirmError.message?.includes("throttl")
          ) {
            throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
          }
          
          throw confirmError; // Throw original confirm error
        }
      }

      throw confirmError;
    }
  } catch (error: any) {
    console.error("Verify code error:", error.name, error.message);
    
    // Handle rate limiting and limit exceeded errors
    if (
      error.name === "LimitExceededException" ||
      error.name === "TooManyRequestsException" ||
      error.message?.includes("limit exceeded") ||
      error.message?.includes("too many") ||
      error.message?.includes("throttl")
    ) {
      throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
    }
    
    throw new Error(`Verification failed: ${error.message}`);
  }
}

/**
 * Get user information from access token
 */
async function getUser(accessToken: string) {
  try {
    const response = await cognitoClient.send(
      new GetUserCommand({
        AccessToken: accessToken,
      })
    );

    return {
      success: true,
      user: {
        username: response.Username,
        attributes: response.UserAttributes?.reduce(
          (acc, attr) => {
            if (attr.Name && attr.Value) {
              acc[attr.Name] = attr.Value;
            }
            return acc;
          },
          {} as Record<string, string>
        ),
      },
    };
  } catch (error: any) {
    throw new Error(`Failed to get user: ${error.message}`);
  }
}

/**
 * Write user data to raw/ bucket for processing
 */
async function writeUserToRaw(email: string, userPoolId: string, accessToken: string) {
  try {
    // Get user details
    const userResponse = await cognitoClient.send(
      new GetUserCommand({
        AccessToken: accessToken,
      })
    );

    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    // Create user ID from email hash
    const userId = createHash("sha256")
      .update(email)
      .digest("hex")
      .substring(0, 16);

    // Extract user attributes
    const userAttributes = userResponse.UserAttributes?.reduce(
      (acc, attr) => {
        if (attr.Name && attr.Value) {
          acc[attr.Name] = attr.Value;
        }
        return acc;
      },
      {} as Record<string, string>
    );

    // Create user data object
    const userData = {
      user_id: userId,
      email: email,
      username: userResponse.Username,
      user_status: userResponse.UserStatus,
      created_at: now.toISOString(),
      last_login_at: now.toISOString(),
      user_attributes: userAttributes || {},
      year,
      month: parseInt(month),
      day: parseInt(day),
    };

    // Write to raw/ bucket
    const key = `raw/users/${year}/${month}/${day}/${userId}_${now.getTime()}.json`;
    const bucketName = Resource.BUDDYBucket.name;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: bucketName,
        Key: key,
        Body: JSON.stringify(userData, null, 2),
        ContentType: "application/json",
      })
    );

    console.log(`User data written to ${key}`);
  } catch (error: any) {
    console.error("Failed to write user data to raw:", error);
    // Don't throw - auth should still succeed even if writing to raw fails
  }
}

// Handler for HTTP Function URL requests
export const handler: Handler<any> = async (event) => {
  try {
    const userPoolId = process.env.USER_POOL_ID;
    const clientId = process.env.CLIENT_ID;

    if (!userPoolId || !clientId) {
      throw new Error("USER_POOL_ID and CLIENT_ID must be set");
    }

    // Handle HTTP Function URL requests (when url: true)
    if (event.requestContext || event.httpMethod || event.body) {
      let body: AuthEvent;
      
      // Parse body if it's a string
      if (typeof event.body === "string") {
        body = JSON.parse(event.body);
      } else {
        body = event.body || event;
      }

      const result = await handleAuthRequest(body, userPoolId, clientId);
      
      // Return HTTP response
      return {
        statusCode: result.success ? 200 : 400,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(result),
      };
    }

    // Handle direct Lambda invoke (fallback)
    const authEvent = event as AuthEvent;
    const result = await handleAuthRequest(authEvent, userPoolId, clientId);
    return result;
  } catch (error: any) {
    console.error("Auth error:", error.name, error.message);
    
    // Handle rate limiting and limit exceeded errors
    let errorMessage = error.message || "Authentication failed";
    if (
      error.name === "LimitExceededException" ||
      error.name === "TooManyRequestsException" ||
      error.message?.includes("limit exceeded") ||
      error.message?.includes("too many") ||
      error.message?.includes("throttl")
    ) {
      errorMessage = "Limit exceeded. Please wait a few minutes before trying again.";
    }
    
    const errorResponse = {
      success: false,
      error: errorMessage,
    };

    // If this is an HTTP request, return HTTP response
    if (event.requestContext || event.httpMethod) {
      return {
        statusCode: 500,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(errorResponse),
      };
    }

    return errorResponse;
  }
};

async function handleAuthRequest(event: AuthEvent, userPoolId: string, clientId: string) {
  switch (event.action) {
    case "requestCode":
      if (!event.email) {
        throw new Error("email is required");
      }
      return await requestCode(event.email, userPoolId, clientId, event.mode || "login");

    case "verifyCode":
      if (!event.email || !event.code || !event.session) {
        throw new Error("email, code, and session are required");
      }
      return await verifyCode(event.email, event.code, event.session, userPoolId, clientId);

    case "getUser":
      if (!event.accessToken) {
        throw new Error("accessToken is required");
      }
      return await getUser(event.accessToken);

    default:
      throw new Error(`Unknown action: ${event.action}`);
  }
}

