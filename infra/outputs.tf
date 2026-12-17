output "api_url" {
  description = "Base URL of the HTTP API (frontend uses this as NEXT_PUBLIC_API_URL)"
  value       = aws_apigatewayv2_stage.default.invoke_url
}

output "sns_topic_arn" {
  description = "SNS topic ARN for shortage alerts"
  value       = aws_sns_topic.alerts.arn
}

output "amplify_url" {
  description = "Amplify Hosting URL (when github_repo and github_token are set)"
  value       = length(aws_amplify_app.frontend) > 0 ? "https://main.${aws_amplify_app.frontend[0].default_domain}" : null
}
