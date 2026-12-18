# One entry per handler in backend/src/handlers/<name>.ts. Add a line here to ship a new endpoint.
locals {
  functions = {
    health                 = { route = "GET /health" }
    "list-bundles"         = { route = "GET /bundles" }
    "claim-bundle"         = { route = "POST /bundles/{id}/claim" }
    "confirm-pickup"       = { route = "POST /bundles/{id}/confirm" }
    "release-bundle"       = { route = "POST /bundles/{id}/release" }
    "deliver-bundle"       = { route = "POST /bundles/{id}/deliver" }
    "reroute-bundle"       = { route = "POST /bundles/{id}/reroute" }
    "get-route"            = { route = "GET /bundles/{id}/route" }
    "sweep-expired-claims" = { route = "POST /admin/sweep" }
    "list-shelters"        = { route = "GET /shelters" }
    "shelter-update"       = { route = "POST /shelters/{id}/stock" }
    "volunteer-checkin"    = { route = "POST /checkins" }
    "ask-dispatch"         = { route = "POST /ask" }
    "admin-reset"          = { route = "POST /admin/reset" }
  }
}

data "archive_file" "fn" {
  for_each    = local.functions
  type        = "zip"
  source_file = "${path.module}/../backend/dist/${each.key}/index.mjs"
  output_path = "${path.module}/build/${each.key}.zip"
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "fn" {
  for_each           = local.functions
  name               = "${var.project}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "fn_logs" {
  for_each   = local.functions
  role       = aws_iam_role.fn[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

data "aws_iam_policy_document" "lambda_ddb" {
  statement {
    actions = [
      "dynamodb:GetItem",
      "dynamodb:PutItem",
      "dynamodb:UpdateItem",
      "dynamodb:Scan",
    ]
    resources = [aws_dynamodb_table.main.arn]
  }
}

resource "aws_iam_role_policy" "fn_ddb" {
  for_each = local.functions
  name     = "${var.project}-${each.key}-ddb"
  role     = aws_iam_role.fn[each.key].id
  policy   = data.aws_iam_policy_document.lambda_ddb.json
}

data "aws_iam_policy_document" "lambda_sns" {
  statement {
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.alerts.arn]
  }
}

resource "aws_iam_role_policy" "fn_sns" {
  for_each = local.functions
  name     = "${var.project}-${each.key}-sns"
  role     = aws_iam_role.fn[each.key].id
  policy   = data.aws_iam_policy_document.lambda_sns.json
}

# Only the route Lambda may call Amazon Location Routes (IAM auth, no API key).
# Action and ARN per the Service Authorization Reference for geo-routes.
data "aws_iam_policy_document" "route_geo" {
  statement {
    actions   = ["geo-routes:CalculateRoutes"]
    resources = ["arn:aws:geo-routes:${var.region}::provider/default"]
  }
}

resource "aws_iam_role_policy" "route_geo" {
  name   = "${var.project}-get-route-geo"
  role   = aws_iam_role.fn["get-route"].id
  policy = data.aws_iam_policy_document.route_geo.json
}

resource "aws_cloudwatch_log_group" "fn" {
  for_each          = local.functions
  name              = "/aws/lambda/${var.project}-${each.key}"
  retention_in_days = 7
}

resource "aws_lambda_function" "fn" {
  for_each         = local.functions
  function_name    = "${var.project}-${each.key}"
  role             = aws_iam_role.fn[each.key].arn
  runtime          = "nodejs22.x"
  handler          = "index.handler"
  architectures    = ["arm64"]
  memory_size      = 256
  timeout          = 29 # Remora ingest(sync) can exceed 10s; HTTP API caps at 30s
  filename         = data.archive_file.fn[each.key].output_path
  source_code_hash = data.archive_file.fn[each.key].output_base64sha256

  environment {
    variables = {
      TABLE_NAME     = aws_dynamodb_table.main.name
      LEASE_MINUTES  = var.lease_minutes
      SNS_TOPIC_ARN  = aws_sns_topic.alerts.arn
      REMORA_API_KEY = var.remora_api_key
    }
  }

  depends_on = [aws_cloudwatch_log_group.fn]
}
