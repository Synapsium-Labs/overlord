# The GitHub App's three parameters, created here with a placeholder so their names, type, key and tags are code. The
# operator writes the real values (README, step 5, from a file only they can read) and Terraform never manages the
# value again (ignore_changes), so the key and the webhook secret never pass through a Terraform variable, a plan or
# the state. Encrypted with the account's AWS-managed SSM key; the module's functions read them at run time.

resource "aws_ssm_parameter" "github_app_id" {
  name        = local.app_parameters.github_app_id
  description = "GitHub App id of the spot runners. Written by the operator (README, step 5)."
  type        = "SecureString"
  value       = "placeholder: written by the operator"

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "github_app_key_base64" {
  name        = local.app_parameters.github_app_key_base64
  description = "GitHub App private key of the spot runners, base64 of the PEM. Written by the operator (README, step 5)."
  type        = "SecureString"
  value       = "placeholder: written by the operator"

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "github_app_webhook_secret" {
  name        = local.app_parameters.github_app_webhook_secret
  description = "Webhook secret of the spot runners' GitHub App. Written by the operator (README, step 5)."
  type        = "SecureString"
  value       = "placeholder: written by the operator"

  lifecycle {
    ignore_changes = [value]
  }
}
