output "api_url" {
  description = "Base URL of the HTTP API (frontend uses this as NEXT_PUBLIC_API_URL)"
  value       = aws_apigatewayv2_stage.default.invoke_url
}

output "sns_topic_arn" {
  description = "SNS topic ARN for shortage alerts"
  value       = aws_sns_topic.alerts.arn
}
