/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: "BUDDY",
      removal: input?.stage === "production" ? "retain" : "remove",
      protect: ["production"].includes(input?.stage),
      home: "aws",
    };
  },
  async run() {
    const { bucket } = await import("./infra/storage");
    // const api = await import("./in  events: ["s3:ObjectCreated:*", "s3:ObjectRemoved:*"]fra/api");
    const nextjs = await import("./infra/web");
    const glue = await import("./infra/glue");
    const functions = await import("./infra/functions");
    const auth = await import("./infra/auth");
    const athena = await import("./infra/athena");
    const crawlers = await import("./infra/crawlers");

    return {
      BUDDYBucket: bucket,
      MyWeb: nextjs.web.url,
      ConversionFunction: functions,
      //RawToIcebergJob: glue.processingJob,
      UserPool: auth.userPool.id,
      UserPoolClient: auth.userPoolClient.id,
      AuthFunction: functions.authFunction,
      MatchingFunction: functions.matchingFunction,
      AthenaDatabase: athena.athenaDatabase,
      CrawlerRole: crawlers.crawlerRole.arn,
    };
  },
});
