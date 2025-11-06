import { bucket } from "./storage";



export const web = new sst.aws.Nextjs("BUDDYWeb", {
  path: "packages/web",
  link: [bucket],
});