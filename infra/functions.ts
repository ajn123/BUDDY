import { bucket } from "./storage";

export const conversingFunction = new sst.aws.Function("ConversionFunction", {
  link: [bucket],
  handler: "packages/functions/src/conversion.handler",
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
