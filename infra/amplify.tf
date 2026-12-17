resource "aws_amplify_app" "frontend" {
  count        = var.github_token != "" && var.github_repo != "" ? 1 : 0
  name         = var.project
  repository   = var.github_repo
  access_token = var.github_token
  platform     = "WEB_COMPUTE"

  environment_variables = {
    AMPLIFY_MONOREPO_APP_ROOT = "frontend"
    NEXT_PUBLIC_API_URL       = aws_apigatewayv2_stage.default.invoke_url
  }

  build_spec = <<-EOT
    version: 1
    applications:
      - appRoot: frontend
        frontend:
          phases:
            preBuild:
              commands:
                - npm ci
            build:
              commands:
                - npm run build
          artifacts:
            baseDirectory: .next
            files:
              - '**/*'
          cache:
            paths:
              - node_modules/**/*
  EOT
}

resource "aws_amplify_branch" "main" {
  count       = var.github_token != "" && var.github_repo != "" ? 1 : 0
  app_id      = aws_amplify_app.frontend[0].id
  branch_name = "main"
  framework   = "Next.js - SSR"
  stage       = "PRODUCTION"
}
