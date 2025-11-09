import { bucket } from "./storage";
// import * as path from "path"; // Commented out - universal ETL job disabled
// import { athenaDatabase } from "./athena"; // Commented out - universal ETL job disabled

// Note: aws is available globally in SST, no need to import

// Universal ETL job disabled - IAM role kept for potential future use
// IAM role for Glue job with proper trust policy
const glueRole = new aws.iam.Role("GlueJobRole", {
  assumeRolePolicy: JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Action: "sts:AssumeRole",
        Effect: "Allow",
        Principal: {
          Service: "glue.amazonaws.com",
        },
      },
    ],
  }),
});

// Attach AWS managed policy for Glue
new aws.iam.RolePolicyAttachment("GlueServiceRole", {
  role: glueRole.name,
  policyArn: "arn:aws:iam::aws:policy/service-role/AWSGlueServiceRole",
});

// Custom policy for S3 access
const s3Policy = bucket.arn.apply(arn => JSON.stringify({
  Version: "2012-10-17",
  Statement: [
    {
      Effect: "Allow",
      Action: [
        "s3:GetObject",
        "s3:PutObject",
        "s3:DeleteObject"
      ],
      Resource: `${arn}/*`
    },
    {
      Effect: "Allow",
      Action: ["s3:ListBucket"],
      Resource: arn
    }
  ]
}));

new aws.iam.RolePolicy("GlueS3Access", {
  role: glueRole.name,
  policy: s3Policy,
});


// // Upload universal-etl script and etl_utils to S3
// const universalEtlScriptPath = path.join(__dirname, "../../glue/universal-etl.py");
// const universalEtlScript = new aws.s3.BucketObjectv2("UniversalEtlScript", {
//   bucket: bucket.name,
//   key: "glue/universal-etl.py",
//   source: universalEtlScriptPath,
//   contentType: "text/x-python",
// });

// const etlUtilsPath = path.join(__dirname, "../../glue/etl_utils.py");
// const etlUtilsScript = new aws.s3.BucketObjectv2("EtlUtilsScript", {
//   bucket: bucket.name,
//   key: "glue/etl_utils.py",
//   source: etlUtilsPath,
//   contentType: "text/x-python",
// });


// // Create universal ETL Glue job (replaces json-to-table)
// export const universalEtlJob = new aws.glue.Job("UniversalEtlJob", {
//   name: "universal-etl",
//   roleArn: glueRole.arn,
//   command: {
//     name: "glueetl",
//     scriptLocation: bucket.name.apply(name => `s3://${name}/glue/universal-etl.py`),
//     pythonVersion: "3",
//   },
//   defaultArguments: {
//     "--job-language": "python",
//     "--job-bookmark-option": "job-bookmark-enable",
//     "--enable-metrics": "",
//     "--enable-spark-ui": "true",
//     "--spark-event-logs-path": bucket.name.apply(name => `s3://${name}/glue/spark-logs/`),
//     "--enable-continuous-cloudwatch-log": "true",
//     "--S3_BUCKET": bucket.name,
//     "--GLUE_DATABASE": athenaDatabase.name,
//     "--TempDir": bucket.name.apply(name => `s3://${name}/glue/temp/`),
//     "--enable-glue-datacatalog": "true",
//     "--additional-python-modules": "boto3",
//     "--extra-py-files": bucket.name.apply(name => `s3://${name}/glue/etl_utils.py`),
//   },
//   glueVersion: "4.0",
//   maxRetries: 0,
//   numberOfWorkers: 2,
//   workerType: "G.1X",
//   timeout: 60,
// }, {
//   dependsOn: [
//     universalEtlScript,
//     etlUtilsScript,
//     questionsSchemaFile,
//     answersSchemaFile,
//     questionnaireResponsesSchemaFile,
//     buddyMatchesSchemaFile,
//     usersSchemaFile,
//   ],
// });

// Keep json-to-table job for backward compatibility (aliases to universal-etl)
export const jsonToTableJob = null;