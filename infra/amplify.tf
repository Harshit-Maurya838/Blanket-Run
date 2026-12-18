# Manual-deploy Amplify app: git-connected builds fail in our free-plan account
# (no AWSServiceRoleForAmplify template), so we upload the static export with frontend/scripts/deploy.sh.
resource "aws_amplify_app" "frontend" {
  name     = var.project
  platform = "WEB"
}

resource "aws_amplify_branch" "main" {
  app_id      = aws_amplify_app.frontend.id
  branch_name = "main"
  stage       = "PRODUCTION"
}
