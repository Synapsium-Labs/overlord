# The organisation runner group the spot runners register into: limited to the one repository, and allowing a public
# repository (this one is public; fast-merge spec §15.1 argues why that is acceptable here). GitHub's Team plan has no
# "selected workflows" restriction, so the pre-job hook (ami/job-policy.mjs) is what refuses untrusted jobs.

data "github_repository" "this" {
  full_name = var.github_repository
}

resource "github_actions_runner_group" "spot" {
  name                       = var.runner_group_name
  visibility                 = "selected"
  selected_repository_ids    = [data.github_repository.this.repo_id]
  allows_public_repositories = true
}
