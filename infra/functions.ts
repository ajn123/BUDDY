import { bucket } from "./storage";
import { userPool, userPoolClient } from "./auth";

export const conversingFunction = new sst.aws.Function("ConversionFunction", {
  link: [bucket,],
  handler: "packages/functions/src/conversion.handler",
  environment: {
    GLUE_DATABASE: process.env.GLUE_DATABASE ?? "buddysystem",
    GLUE_TABLE: process.env.GLUE_TABLE ?? "questions",
  },
  permissions: [
    // Glue job permissions commented out - universal ETL job disabled
    // {
    //   actions: ["glue:StartJobRun"],
    //   resources: ["*"],
    // },
  ],
});
 
// Set up bucket notification to trigger Lambda when files are uploaded to raw/
bucket.notify({
  notifications: [
    {
      name: "RawDataProcessing",
      function: conversingFunction.arn,
      filterPrefix: "raw/",
      events: ["s3:ObjectCreated:*"],
    },
  ],
});

// Auth function for handling authentication
export const authFunction = new sst.aws.Function("AuthFunction", {
  link: [bucket],
  url: true,
  handler: "packages/functions/src/auth.handler",
  timeout: "30 seconds",
  environment: {
    USER_POOL_ID: userPool.id,
    CLIENT_ID: userPoolClient.id,
  },
  permissions: [
    {
      actions: [
        "cognito-idp:SignUp",
        "cognito-idp:ConfirmSignUp",
        "cognito-idp:ResendConfirmationCode",
        "cognito-idp:InitiateAuth",
        "cognito-idp:RespondToAuthChallenge",
        "cognito-idp:GetUser",
        "cognito-idp:AdminGetUser",
        "cognito-idp:AdminCreateUser",
        "cognito-idp:AdminSetUserPassword",
        "cognito-idp:AdminUpdateUserAttributes",
        "cognito-idp:AdminInitiateAuth",
        "cognito-idp:AdminRespondToAuthChallenge",
      ],
      resources: ["*"], // Cognito permissions - using wildcard since userPool.arn is an Output
    },
    {
      actions: ["s3:PutObject"],
      resources: ["*"], // S3 permissions are also granted via bucket link
    },
  ],
});

// Matching function for finding buddy matches
export const matchingFunction = new sst.aws.Function("MatchingFunction", {
  link: [bucket],
  url: true,
  handler: "packages/functions/src/matching.handler",
  timeout: "60 seconds",
  permissions: [
    {
      actions: ["s3:GetObject", "s3:PutObject", "s3:ListBucket"],
      resources: ["*"], // S3 permissions for reading questionnaire responses and creating matches
    },
  ],
});






