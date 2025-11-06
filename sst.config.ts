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
    const conversingFunction = await import("./infra/functions");

    return {
      BUDDYBucket: bucket,
      MyWeb: nextjs.web.url,
      ConversionFunction: conversingFunction,
    };
  },
});
