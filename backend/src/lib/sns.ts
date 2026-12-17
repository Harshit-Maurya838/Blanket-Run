import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";

const sns = new SNSClient({});

export async function publishShortageAlert(
  subject: string,
  message: string,
): Promise<{ published: boolean; messageId?: string }> {
  const topicArn = process.env.SNS_TOPIC_ARN?.trim();
  if (!topicArn) {
    return { published: false };
  }

  const res = await sns.send(
    new PublishCommand({
      TopicArn: topicArn,
      Subject: subject.slice(0, 100),
      Message: message,
    }),
  );

  return { published: true, messageId: res.MessageId };
}
