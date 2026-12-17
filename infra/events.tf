resource "aws_cloudwatch_event_rule" "sweep" {
  name                = "${var.project}-sweep-expired-claims"
  description         = "Sweep expired bundle claim locks every 5 minutes"
  schedule_expression = "rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "sweep" {
  rule      = aws_cloudwatch_event_rule.sweep.name
  target_id = "sweep-expired-claims"
  arn       = aws_lambda_function.fn["sweep-expired-claims"].arn
}

resource "aws_lambda_permission" "eventbridge_sweep" {
  statement_id  = "AllowEventBridgeSweep"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.fn["sweep-expired-claims"].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.sweep.arn
}
