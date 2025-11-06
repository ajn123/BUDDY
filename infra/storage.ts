export const bucket = new sst.aws.Bucket("BUDDYBucket", {
  // No bucket policy deny needed for processed/curated/archive zones
  // Security is enforced via IAM permissions - only the Lambda function
  // has IAM permissions to write to these zones (granted via link and explicit permissions)
  // This is simpler and more reliable than trying to coordinate bucket policy with IAM roles
});