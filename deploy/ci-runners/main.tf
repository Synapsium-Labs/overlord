# Ephemeral Graviton spot runners for one public repository (fast-merge spec §15, track B as revised, D-TBD-spot-runners).
#
# Layout: network.tf (the runners' own VPC, no NAT), iam.tf (the permissions boundary and the runner's role),
# runners.tf (the maintained runner module, ephemeral JIT on spot), budget.tf (the alarm and the automatic stop).
# server/test/ci-runners-isolation.test.ts pins the isolation properties of all four.

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.tags
  }
}

# GitHub: the runner group (github.tf). No token is configured here, by design: with none, the provider falls back to
# the GitHub CLI's own login (`gh auth token`), so whoever applies uses their own gh session and no token is ever
# exported, printed or stored. Creating an organisation runner group needs the admin:org scope on that login.
provider "github" {
  owner = local.github_owner
}

data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}

locals {
  # Every resource carries this tag: the provider's default_tags for everything Terraform creates, the module's
  # tags for its launch template, so the instances the scale-up function starts carry it too.
  tags = {
    "ci-runners" = "true"
  }

  github_owner = split("/", var.github_repository)[0]

  account   = data.aws_caller_identity.current.account_id
  partition = data.aws_partition.current.partition

  # The module keeps every parameter under one root (its ssm_paths default with use_prefix): the GitHub App's three,
  # which the operator creates, and the runner config and one-job tokens, which the module writes.
  ssm_root          = "/github-action-runners/${var.prefix}"
  ssm_arn           = "arn:${local.partition}:ssm:${var.aws_region}:${local.account}:parameter${local.ssm_root}"
  app_parameters    = { for k in ["github_app_id", "github_app_key_base64", "github_app_webhook_secret"] : k => "${local.ssm_root}/app/${k}" }
  runner_config_arn = "${local.ssm_arn}/runners/config"
  runner_tokens_arn = "${local.ssm_arn}/runners/tokens"
}
