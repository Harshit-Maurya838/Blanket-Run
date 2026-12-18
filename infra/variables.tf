variable "region" {
  description = "AWS region for all resources"
  type        = string
  default     = "ap-southeast-2"
}

variable "project" {
  description = "Name prefix for every resource"
  type        = string
  default     = "blanket-run"
}

variable "lease_minutes" {
  description = "Bundle claim lease duration in minutes"
  type        = string
  default     = "45"
}

variable "alert_emails" {
  description = "Email addresses subscribed to SNS shortage alerts"
  type        = list(string)
  default     = []
}

variable "remora_api_key" {
  description = "Remora SDK API key (optional; falls back to DynamoDB matching when empty)"
  type        = string
  sensitive   = true
  default     = ""
}

variable "github_repo" {
  description = "GitHub repository URL for Amplify Hosting (optional)"
  type        = string
  default     = ""
}

variable "github_token" {
  description = "GitHub personal access token for Amplify Hosting (optional)"
  type        = string
  sensitive   = true
  default     = ""
}
