# SMS Troubleshooting Guide

## Common Issue: Not Receiving SMS Messages

If you're not receiving SMS verification codes, this is likely due to AWS SNS SMS Sandbox restrictions.

### AWS SNS SMS Sandbox Mode

By default, AWS Cognito uses SNS in **SMS Sandbox mode**. In sandbox mode:
- You can only send SMS to **verified phone numbers**
- You must verify your phone number in the AWS SNS Console before receiving SMS

### Solution 1: Verify Your Phone Number (Development/Testing)

1. Go to [AWS SNS Console](https://console.aws.amazon.com/sns/v3/home)
2. Navigate to **Text messaging (SMS)** in the left sidebar
3. Click on **Phone numbers** → **Origination phone numbers**
4. Click **Request phone number** or go to **Sandbox** tab
5. Add your phone number to the sandbox
6. AWS will send you a verification code
7. Enter the code to verify your phone number
8. Now you can receive SMS from Cognito

### Solution 2: Request SMS Sandbox Removal (Production)

For production, you need to request SMS sandbox removal:

1. Go to [AWS SNS Console](https://console.aws.amazon.com/sns/v3/home)
2. Navigate to **Text messaging (SMS)** → **Text messaging preferences**
3. Click **Edit** on "Account spending limit"
4. Click **Request production access**
5. Fill out the form:
   - Use case: Authentication/Verification
   - Website URL: Your application URL
   - Sample messages: "Your verification code is {####}"
6. Submit the request
7. AWS will review (usually takes 24-48 hours)
8. Once approved, you can send SMS to any phone number

### Solution 3: Check CloudWatch Logs

Check if SMS is being sent but failing:

1. Go to [CloudWatch Logs](https://console.aws.amazon.com/cloudwatch/home#logsV2:log-groups)
2. Find the log group for your AuthFunction
3. Look for errors related to:
   - `SNS` errors
   - `SMS` delivery failures
   - `InvalidParameterException`
   - `ThrottlingException`

### Solution 4: Verify IAM Permissions

Ensure the Cognito SNS role has proper permissions:

1. Go to [IAM Console](https://console.aws.amazon.com/iam/home)
2. Find the role `CognitoSnsRole-*` (created by your infrastructure)
3. Verify it has `sns:Publish` permission
4. Check the trust relationship allows `cognito-idp.amazonaws.com`

### Solution 5: Check Phone Number Format

Ensure phone numbers are in E.164 format:
- ✅ Correct: `+1234567890` (US), `+447911123456` (UK)
- ❌ Incorrect: `1234567890`, `(123) 456-7890`, `123-456-7890`

### Solution 6: Test with AWS CLI

Test SMS directly via AWS CLI:

```bash
aws sns publish \
  --phone-number "+1234567890" \
  --message "Test message from AWS SNS"
```

If this fails, the issue is with SNS configuration, not Cognito.

### Solution 7: Use Email Verification (Temporary Workaround)

If SMS is not working, you can temporarily use email verification:

1. Update `infra/auth.ts` to use email instead of phone
2. Or add email as an alternative verification method
3. Note: This requires users to have an email address

### Common Error Messages

- **"Invalid phone number"**: Phone number not in E.164 format
- **"SMS delivery failed"**: Phone number not verified in sandbox, or sandbox not removed
- **"ThrottlingException"**: Too many SMS requests - wait a few minutes
- **"InvalidParameterException"**: Check IAM role configuration

### Quick Check Commands

```bash
# Check if your phone number is verified in SNS sandbox
aws sns list-sms-sandbox-phone-numbers

# Check Cognito User Pool SMS configuration
aws cognito-idp describe-user-pool --user-pool-id <YOUR_POOL_ID> | grep -i sms

# Check IAM role permissions
aws iam get-role-policy --role-name CognitoSnsRole-* --policy-name CognitoSnsPolicy
```

## Next Steps

1. **For Development**: Verify your phone number in SNS Sandbox
2. **For Production**: Request SMS sandbox removal from AWS
3. **Check Logs**: Review CloudWatch logs for specific errors
4. **Test Directly**: Use AWS CLI to test SMS delivery

