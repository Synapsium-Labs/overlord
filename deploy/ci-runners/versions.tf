terraform {
  # 1.11 is the first with write-only arguments (ssm.tf).
  required_version = ">= 1.11.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.33"
    }
    github = {
      source  = "integrations/github"
      version = "6.13.0"
    }
  }
}
