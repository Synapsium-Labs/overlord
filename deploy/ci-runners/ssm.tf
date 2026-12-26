# The GitHub App's three parameters, created here with a placeholder so their names, type, key and tags are code. The
# operator writes the real values (README, step 4). The placeholder goes in through the write-only argument value_wo, so
# the provider keeps no value of these parameters in the state, at any later refresh. A plain `value`, even with
# ignore_changes = [value], is read back from SSM, decrypted, into the state at the next apply.
# So never `terraform import` them (an import reads the value into the state), and never raise value_wo_version: that
# writes the placeholder over the real value. A change of description is ignored, because writing a value without one
# may clear it. Encrypted with the account's AWS-managed SSM key; the module's functions read them at run time.

resource "aws_ssm_parameter" "github_app_id" {
  name        = local.app_parameters.github_app_id
  description = "GitHub App id of the spot runners. Written by the operator (README, step 5)."
  type        = "SecureString"

  value_wo         = "placeholder: written by the operator"
  value_wo_version = 1

  lifecycle {
    ignore_changes = [description]
  }
}

resource "aws_ssm_parameter" "github_app_key_base64" {
  name        = local.app_parameters.github_app_key_base64
  description = "GitHub App private key of the spot runners, base64 of the PEM. Written by the operator (README, step 5)."
  type        = "SecureString"

  value_wo         = "placeholder: written by the operator"
  value_wo_version = 1

  lifecycle {
    ignore_changes = [description]
  }
}

resource "aws_ssm_parameter" "github_app_webhook_secret" {
  name        = local.app_parameters.github_app_webhook_secret
  description = "Webhook secret of the spot runners' GitHub App. Written by the operator (README, step 5)."
  type        = "SecureString"

  value_wo         = "placeholder: written by the operator"
  value_wo_version = 1

  lifecycle {
    ignore_changes = [description]
  }
}
