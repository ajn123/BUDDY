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
  action: "requestCode" | "verifyCode" | "getUser" | "refreshToken";
  email?: string;
  code?: string;
  session?: string;
  accessToken?: string;
  refreshToken?: string;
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

          // SECURITY: Always require email verification for login (even for confirmed users)
          // This prevents unauthorized access by requiring proof of email ownership
          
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

          // For ALL users (confirmed and unconfirmed), use native OTP flow
          // Use USER_AUTH flow which supports OTP authentication
          // Note: This requires the User Pool to have SignInPolicy configured with EMAIL_OTP
          // If not configured, this will fail and we'll need to configure it manually
          try {
            // Try USER_AUTH flow first (requires SignInPolicy configuration)
            let authResponse;
            try {
              authResponse = await cognitoClient.send(
                new InitiateAuthCommand({
                  AuthFlow: "USER_AUTH",
                  ClientId: clientId,
                  AuthParameters: {
                    USERNAME: normalizedEmail,
                  },
                })
              );
            } catch (userAuthError: any) {
              // If USER_AUTH fails, try AdminInitiateAuth as fallback
              if (
                userAuthError.name === "InvalidParameterException" ||
                userAuthError.message?.includes("Invalid auth flow") ||
                userAuthError.message?.includes("USER_AUTH") ||
                userAuthError.message?.includes("not supported")
              ) {
                console.log(`USER_AUTH not available, trying AdminInitiateAuth for ${normalizedEmail}`);
                // Fallback: Use AdminInitiateAuth with USER_AUTH flow
                authResponse = await cognitoClient.send(
                  new AdminInitiateAuthCommand({
                    UserPoolId: userPoolId,
                    ClientId: clientId,
                    AuthFlow: "USER_AUTH",
                    AuthParameters: {
                      USERNAME: normalizedEmail,
                    },
                  })
                );
              } else {
                throw userAuthError;
              }
            }

            console.log(`Auth response for ${normalizedEmail}:`, {
              challengeName: authResponse.ChallengeName,
              hasSession: !!authResponse.Session,
              hasTokens: !!authResponse.AuthenticationResult,
              challengeParameters: authResponse.ChallengeParameters,
            });

            // Check if we got a challenge (OTP required)
            if (authResponse.ChallengeName && authResponse.Session) {
              const challengeName = authResponse.ChallengeName;
              
              // If we got SELECT_CHALLENGE, we need to respond with EMAIL_OTP selection
              if (challengeName === "SELECT_CHALLENGE") {
                console.log(`Selecting EMAIL_OTP for ${normalizedEmail}`);
                // Respond to SELECT_CHALLENGE by selecting EMAIL_OTP
                // The ANSWER parameter should contain the selected challenge type
                const selectResponse = await cognitoClient.send(
                  new RespondToAuthChallengeCommand({
                    ClientId: clientId,
                    ChallengeName: "SELECT_CHALLENGE",
                    Session: authResponse.Session,
                    ChallengeResponses: {
                      USERNAME: normalizedEmail,
                      ANSWER: "EMAIL_OTP", // Select email OTP using ANSWER parameter
                    },
                  })
                );

                console.log(`After SELECT_CHALLENGE response for ${normalizedEmail}:`, {
                  challengeName: selectResponse.ChallengeName,
                  hasSession: !!selectResponse.Session,
                  hasTokens: !!selectResponse.AuthenticationResult,
                });

                // After selecting EMAIL_OTP, we should get EMAIL_OTP challenge
                if (selectResponse.ChallengeName === "EMAIL_OTP" && selectResponse.Session) {
                  console.log(`OTP verification code sent to ${normalizedEmail} via EMAIL_OTP challenge`);
                  return {
                    success: true,
                    session: selectResponse.Session,
                    challengeName: "EMAIL_OTP",
                    message: "Verification code sent. Please check your email for the one-time password (OTP).",
                  };
                }

                // If we got tokens directly (shouldn't happen, but handle it)
                if (selectResponse.AuthenticationResult) {
                  await writeUserToRaw(normalizedEmail, userPoolId, selectResponse.AuthenticationResult.AccessToken!);
                  return {
                    success: true,
                    accessToken: selectResponse.AuthenticationResult.AccessToken,
                    idToken: selectResponse.AuthenticationResult.IdToken,
                    refreshToken: selectResponse.AuthenticationResult.RefreshToken,
                    message: "Logged in successfully",
                  };
                }

                // Return the session even if challenge name is different
                return {
                  success: true,
                  session: selectResponse.Session || authResponse.Session,
                  challengeName: selectResponse.ChallengeName || challengeName,
                  message: "Verification code sent. Please check your email for the one-time password (OTP).",
                };
              }
              
              // Check if it's an OTP challenge (EMAIL_OTP, SMS_OTP, etc.)
              if (challengeName.includes("OTP") || challengeName === "CUSTOM_CHALLENGE") {
                console.log(`OTP verification code sent to ${normalizedEmail} via USER_AUTH flow (challenge: ${challengeName})`);
                return {
                  success: true,
                  session: authResponse.Session, // Store the session for OTP verification
                  challengeName: challengeName,
                  message: "Verification code sent. Please check your email for the one-time password (OTP).",
                };
              }
              
              // If it's a different challenge, still return the session
              console.log(`Challenge received for ${normalizedEmail}: ${challengeName}`);
              return {
                success: true,
                session: authResponse.Session,
                challengeName: challengeName,
                message: "Verification code sent. Please check your email for the one-time password (OTP).",
              };
            }

            // If we got tokens directly (shouldn't happen with OTP, but handle it)
            if (authResponse.AuthenticationResult) {
              await writeUserToRaw(normalizedEmail, userPoolId, authResponse.AuthenticationResult.AccessToken!);
              return {
                success: true,
                accessToken: authResponse.AuthenticationResult.AccessToken,
                idToken: authResponse.AuthenticationResult.IdToken,
                refreshToken: authResponse.AuthenticationResult.RefreshToken,
                message: "Logged in successfully",
              };
            }

            // If we got here, the response is unexpected - log it for debugging
            console.error("Unexpected auth response:", JSON.stringify(authResponse, null, 2));
            throw new Error(`Unexpected auth response - no challenge or tokens. ChallengeName: ${authResponse.ChallengeName || "none"}, HasSession: ${!!authResponse.Session}`);
          } catch (authError: any) {
            console.error("Error initiating OTP auth:", authError);
            console.error("Auth error details:", {
              name: authError.name,
              message: authError.message,
              code: authError.$metadata?.httpStatusCode,
            });
            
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
            
            // Check for user not found
            if (authError.name === "UserNotFoundException") {
              throw new Error("No account found with this email. Please sign up first.");
            }
            
            // Check for invalid auth flow (USER_AUTH might not be enabled)
            if (
              authError.name === "InvalidParameterException" ||
              authError.message?.includes("Invalid auth flow") ||
              authError.message?.includes("USER_AUTH")
            ) {
              throw new Error("OTP authentication is not properly configured. Please contact support.");
            }
            
            // Check for unsupported user state
            if (
              authError.name === "UnsupportedUserStateException" ||
              authError.message?.includes("UnsupportedUserState") ||
              authError.message?.includes("user state")
            ) {
              throw new Error("Unable to send verification code. Your account may need to be reset. Please contact support.");
            }
            
            throw new Error(`Failed to send OTP: ${authError.message}`);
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
    // Check if this is a USER_AUTH OTP session or a signup confirmation
    // If session looks like a Cognito session token (long string), it's from USER_AUTH
    // If session is email or UserSub, it's from signup
    if (session.length > 50 && !session.includes("@")) {
      // This is a USER_AUTH session - respond to OTP challenge
      try {
        const challengeResponse = await cognitoClient.send(
          new RespondToAuthChallengeCommand({
            ClientId: clientId,
            ChallengeName: "EMAIL_OTP",
            Session: session,
            ChallengeResponses: {
              USERNAME: normalizedEmail,
              EMAIL_OTP_CODE: code, // Use EMAIL_OTP_CODE parameter name
            },
          })
        );

        // If we got tokens, authentication succeeded
        if (challengeResponse.AuthenticationResult) {
          await writeUserToRaw(normalizedEmail, userPoolId, challengeResponse.AuthenticationResult.AccessToken!);
          return {
            success: true,
            accessToken: challengeResponse.AuthenticationResult.AccessToken,
            idToken: challengeResponse.AuthenticationResult.IdToken,
            refreshToken: challengeResponse.AuthenticationResult.RefreshToken,
          };
        }

        throw new Error("Unexpected challenge response - no tokens");
      } catch (challengeError: any) {
        console.error("OTP challenge error:", challengeError);
        
        // Check for limit exceeded errors
        if (
          challengeError.name === "LimitExceededException" ||
          challengeError.name === "TooManyRequestsException" ||
          challengeError.message?.includes("limit exceeded") ||
          challengeError.message?.includes("too many") ||
          challengeError.message?.includes("throttl")
        ) {
          throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
        }
        
        // Check for code mismatch
        if (
          challengeError.name === "CodeMismatchException" ||
          challengeError.name === "ExpiredCodeException" ||
          challengeError.message?.includes("Invalid") ||
          challengeError.message?.includes("expired")
        ) {
          throw new Error("Invalid or expired verification code. Please request a new code.");
        }
        
        throw new Error(`OTP verification failed: ${challengeError.message}`);
      }
    } else {
      // This is a signup confirmation flow - use ConfirmSignUp
      // After confirming, authenticate immediately using USER_PASSWORD_AUTH (no OTP needed)
      try {
        await cognitoClient.send(
          new ConfirmSignUpCommand({
            ClientId: clientId,
            Username: normalizedEmail,
            ConfirmationCode: code,
          })
        );

        console.log(`Signup confirmed for ${normalizedEmail}, authenticating...`);

        // After confirming signup, authenticate immediately using USER_PASSWORD_AUTH
        // This logs the user in without requiring another OTP
        const authResponse = await cognitoClient.send(
          new InitiateAuthCommand({
            AuthFlow: "USER_PASSWORD_AUTH",
            ClientId: clientId,
            AuthParameters: {
              USERNAME: normalizedEmail,
              PASSWORD: "TempPassword123!@#", // Temporary password set during signup
            },
          })
        );

        // If authentication succeeded, return tokens immediately
        if (authResponse.AuthenticationResult) {
          await writeUserToRaw(normalizedEmail, userPoolId, authResponse.AuthenticationResult.AccessToken!);
          return {
            success: true,
            accessToken: authResponse.AuthenticationResult.AccessToken,
            idToken: authResponse.AuthenticationResult.IdToken,
            refreshToken: authResponse.AuthenticationResult.RefreshToken,
          };
        }

        throw new Error("Unexpected auth response after signup confirmation");
      } catch (confirmError: any) {
        console.error("Signup confirmation error:", confirmError);
        
        // Check for limit exceeded errors
        if (
          confirmError.name === "LimitExceededException" ||
          confirmError.name === "TooManyRequestsException" ||
          confirmError.message?.includes("limit exceeded") ||
          confirmError.message?.includes("too many") ||
          confirmError.message?.includes("throttl")
        ) {
          throw new Error("Limit exceeded. Please wait a few minutes before trying again.");
        }
        
        // Check for code mismatch
        if (
          confirmError.name === "CodeMismatchException" ||
          confirmError.name === "ExpiredCodeException" ||
          confirmError.message?.includes("Invalid") ||
          confirmError.message?.includes("expired")
        ) {
          throw new Error("Invalid or expired verification code. Please request a new code.");
        }
        
        // If already confirmed, try to authenticate directly
        if (confirmError.message?.includes("already confirmed")) {
          try {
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

            if (authResponse.AuthenticationResult) {
              await writeUserToRaw(normalizedEmail, userPoolId, authResponse.AuthenticationResult.AccessToken!);
              return {
                success: true,
                accessToken: authResponse.AuthenticationResult.AccessToken,
                idToken: authResponse.AuthenticationResult.IdToken,
                refreshToken: authResponse.AuthenticationResult.RefreshToken,
              };
            }
          } catch (authError: any) {
            throw new Error(`Authentication failed: ${authError.message}`);
          }
        }
        
        throw new Error(`Verification failed: ${confirmError.message}`);
      }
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
 * Refresh access and ID tokens using a refresh token
 * This enables infinite sessions (refresh tokens last up to 10 years)
 */
async function refreshToken(refreshToken: string, clientId: string) {
  try {
    const response = await cognitoClient.send(
      new InitiateAuthCommand({
        AuthFlow: "REFRESH_TOKEN_AUTH",
        ClientId: clientId,
        AuthParameters: {
          REFRESH_TOKEN: refreshToken,
        },
      })
    );

    if (response.AuthenticationResult?.AccessToken && response.AuthenticationResult?.IdToken) {
      return {
        success: true,
        accessToken: response.AuthenticationResult.AccessToken,
        idToken: response.AuthenticationResult.IdToken,
        // Note: Refresh token is not returned in refresh response - use the same one
        refreshToken: refreshToken,
      };
    }

    throw new Error("Failed to refresh tokens");
  } catch (error: any) {
    console.error("Token refresh error:", error);
    
    if (
      error.name === "NotAuthorizedException" ||
      error.message?.includes("Invalid Refresh Token") ||
      error.message?.includes("expired")
    ) {
      throw new Error("Refresh token is invalid or expired. Please log in again.");
    }
    
    throw new Error(`Failed to refresh tokens: ${error.message}`);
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

    case "refreshToken":
      if (!event.refreshToken) {
        throw new Error("refreshToken is required");
      }
      return await refreshToken(event.refreshToken, clientId);

    default:
      throw new Error(`Unknown action: ${event.action}`);
  }
}

