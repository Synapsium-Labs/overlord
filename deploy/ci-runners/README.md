# Spot runners on AWS

Ephemeral Graviton (arm64) spot instances that run this repository's merge-queue jobs and the culprit's bisect, one job
per instance, created when a job asks for one and terminated when it ends. One warm runner waits on weekdays from 08:00
to 19:00 London time; at every other hour the stack scales to zero. The design is the fast-merge spec's track B
(`docs/superpowers/specs/2026-12-10-fast-merge-design.md`, §15); the steps that switch it on are the plan's P2
(`docs/superpowers/plans/2026-12-10-fast-merge.md`). Until the operator sets `CI_POOL_EVENTS`, no workflow routes a job
here.

Everything is code. What stays manual is what only the operator may hold: the GitHub App's credentials (created from
the checked-in manifest and written straight into SSM by a script, never printed), and the admin scope of their own
`gh` login.

| File | What it is |
|---|---|
| `main.tf`, `variables.tf`, `outputs.tf`, `versions.tf`, `backend.tf` | The Terraform root. No value in it names an account, a region, the repository or a person |
| `network.tf` | The runners' own VPC: three public subnets, an internet gateway, no NAT gateway, the default security group emptied |
| `iam.tf` | The permissions boundary on every role of the stack, and the runner's own minimal role |
| `runners.tf` | The maintained [`github-aws-runners`](https://github.com/github-aws-runners/terraform-aws-github-runner) module, pinned to one version: ephemeral JIT runners on spot, one warm runner in working hours |
| `github.tf` | The organisation runner group, limited to the one repository (GitHub provider, authenticated by the `gh` login) |
| `ssm.tf` | The App's three SecureString parameters, created with a placeholder; Terraform writes the placeholder write-only and keeps no value |
| `spot.tf` | EC2 Spot's service-linked role |
| `budget.tf` | The monthly budget, its 80% alarm, and the action that stops new instances at 100% |
| `fetch-lambdas.sh` | Downloads the module's two Lambda bundles and checks their pinned sha256 |
| `app/manifest.json` | The GitHub App, as a manifest: exactly the permissions and the one event the runners need |
| `app/new-app.sh`, `app/store-app.sh`, `app/set-webhook.sh` | Create the App from the manifest, write its credentials into SSM, point its webhook at the runners |
| `ami/runner.pkr.hcl`, `ami/provision.sh` | The image: Ubuntu 24.04 arm64, the runner, Node 22.24.0 and 22.16.0, the server suite's packages, Chromium, a warm npm cache |
| `ami/job-policy.mjs`, `ami/job-started.sh` | The pre-job hook baked into the image, which refuses every job that is not a trusted row of spec §15.1 |

`server/test/ci-runners-isolation.test.ts` and `server/test/ci-runners-job-policy.test.ts` pin the isolation properties
and the hook's rule.

## How it isolates

- **Its own VPC.** Nothing peers with it, nothing else of the account lives in it, and no resource of this stack looks
  up an existing network. Each runner has a public address and a security group with **no ingress** and egress to TCP
  443 and 80 only.
- **Why no NAT gateway.** A NAT gateway costs about 35 USD a month per AZ before any traffic, plus a charge per GB.
  It would buy a private address for each runner, but the empty ingress list already makes the public address useless
  to anyone else, and the runners' traffic goes to GitHub, npm and the browser download on the internet anyway. VPC
  endpoints would cost about 8 USD a month each per AZ and would carry only the start script's two SSM calls.
- **IMDSv2 only, hop limit 1**, on the image and on the launch template, so no container reaches the metadata service.
  The image also drops the job user's own traffic to it (an nftables rule keyed on the `runner` user), and the job user
  has no sudo and no docker group. So a job's steps never hold an AWS credential.
- **The instance role** may read its config parameters, read and delete its own one-job token, and terminate its own
  instance. Nothing else.
- **A permissions boundary on every role** (the module's functions, the pool's scheduler and the runner's): it caps
  each at EC2, SSM, SQS, CloudWatch Logs, `iam:PassRole`, invoking the stack's own functions, and KMS through SSM and
  SQS, then denies any parameter outside this stack's root, any instance not tagged with its environment, any launch
  outside its VPC, any role but the runner's, and any queue, log group or function not named for it. A module upgrade
  cannot widen a role past it.
- **One job per instance.** The runner registers just in time for one job, the pre-job hook checks that job against
  spec §15.1 before any step runs, and the instance terminates itself afterwards. The warm runner is no exception: the
  job that takes it is its only one, and the pool starts the next.
- **One repository.** The webhook ignores every other repository, the runners register into an organisation runner
  group limited to this repository, and the hook refuses any other.
- **Spend.** At most `max_concurrent_instances` (20) instances at once. A monthly budget (300 USD) mails at 80% of
  actual spend and at 100% of forecast spend, and at 100% of actual spend attaches a deny of `RunInstances` and
  `CreateFleet` to the roles of both functions that start instances. The budget measures spot usage of the runner
  types: a member account of an organisation cannot activate a cost-allocation tag itself. Function logs are kept 7
  days.
- **Tags.** Every resource carries `ci-runners = true`.

## Where the private values live

In a directory of the operator's own, **outside this repository**: `terraform.tfvars` (from `terraform.tfvars.example`),
`backend.hcl` (the state bucket, key, region and lock table), a small bootstrap that creates the state bucket and the
lock table (its own state stays local there), and Terraform's working directory (`TF_DATA_DIR`): the repository's
text-scanning tests walk `deploy/`, and a provider binary there breaks them. The GitHub App's key and webhook secret
never touch either place, or the Terraform state: `app/store-app.sh` writes them straight into SSM, and `ssm.tf`
creates the parameters write-only, so no refresh reads a value back into the state.

### If you applied an earlier version of `ssm.tf`

The earlier version set the three parameters with a plain `value` and `ignore_changes`. That stops updates, not
refreshes: an apply after the real values were stored copied them, decrypted, into the state. If you stored real values
after applying it, do this once (with only the placeholder ever stored, there is nothing to do):

1. **Treat that state as holding the App's private key and webhook secret**, and every saved plan and local state backup
   made from it.
2. **Apply this version.** The first apply over the earlier state writes the placeholder over all three parameters, so
   the runners stop registering until step 3 is done.
3. **Rotate and store again.** In the App's settings, generate a new private key, delete the old one, and set a new
   webhook secret. Then write the App's id, the new key (base64, on one line) and the new secret, each from a file only
   you can read (`umask 077`), and delete the files:

   ```
   aws ssm put-parameter --overwrite --type SecureString \
     --name /github-action-runners/ci-runners/app/<parameter> --value file://<file>
   ```

   `<parameter>` is `github_app_id`, `github_app_key_base64` or `github_app_webhook_secret`.
4. **Remove the old state versions** from the state bucket: every version but the current one, which this apply wrote
   without any value.

## Operator steps, in order

Run these from a shell of your own, never from a session, in `deploy/ci-runners` of a checkout of `main`, with
`AWS_PROFILE` naming your credentials for the runners' account and, for every Terraform and Packer step,
`export TF_DATA_DIR=<private>/tf-data` (an absolute path). `<private>` is your private directory, `<org>` the
organisation and `<owner>/<repo>` this repository. Every Terraform step needs Terraform 1.11 or newer. A session may
run the read-only `terraform plan` and `packer validate`; every `apply`, `build` and `destroy` is yours.

**1. State.** `cd <private>/bootstrap && terraform init && terraform apply`, then, back here:

```
./fetch-lambdas.sh
terraform init -backend-config=<private>/backend.hcl
```

**2. The network, the boundary, the budget, the runner group and the App's parameter placeholders.** Creating an
organisation runner group needs the `admin:org` scope on your `gh` login; Terraform uses that login and nothing else.

```
gh auth refresh -h github.com -s admin:org
terraform apply -var-file=<private>/terraform.tfvars -var runners_enabled=false
```

**3. The image** (and again at least monthly: the runner's self-update is off, and GitHub stops sending jobs to a
runner more than 30 days behind its latest release):

```
packer init ami
packer build -var region=<region> -var github_repository=<owner>/<repo> \
  -var subnet_id=$(terraform output -raw image_build_subnet_id) ami
```

**4. The GitHub App, from the manifest.** `./app/new-app.sh <org>` opens GitHub's create-from-manifest page with
`app/manifest.json` (permissions: Actions, Checks and Metadata read; organisation Self-hosted runners read and write;
the one event Workflow job). Rename the App there if its name is taken, and create it. GitHub then redirects to a local
address nothing listens on: copy the `code` from the browser's address bar (it is valid for one hour, and it can be
exchanged for the App's private key, so keep it to yourself), and:

```
./app/store-app.sh <code>
```

It exchanges the code, writes the App's id, private key and webhook secret straight into the three SSM parameters from
files only you can read, deletes those files and prints only the parameter names and the App's install link. Open the
link, choose **Only select repositories**, and pick this repository.

**5. The runners, then the webhook:**

```
terraform apply -var-file=<private>/terraform.tfvars
./app/set-webhook.sh
```

`set-webhook.sh` points the App's webhook at the endpoint the apply created; the secret is already the one GitHub made
from the manifest.

**6. Canary and switch.** The plan's P2 steps: the canary, the negative test, one full run, then
`CI_POOL_EVENTS=["merge_group","workflow_run"]`. The way back at any time:

```
gh variable set CI_POOL_EVENTS --repo <owner>/<repo> --body '[]'
```

## When the budget stops

At 100% of the month's ceiling the budget action attaches `ci-runners-budget-stop` to the scale-up and pool functions'
roles, and no new instance starts; queued jobs wait, so set `CI_POOL_EVENTS` to `[]` to send them to hosted runners. To
resume after raising the ceiling or at the month's turn:

```
aws budgets describe-budget-actions-for-budget --account-id <account> --budget-name ci-runners-monthly --query 'Actions[].ActionId'
aws budgets execute-budget-action --account-id <account> --budget-name ci-runners-monthly --action-id <id> --execution-type REVERSE_BUDGET_ACTION
```

## Teardown

`terraform destroy -var-file=<private>/terraform.tfvars` removes everything it created: the network, the functions,
the runner group, the App's parameters and the Spot service-linked role. Then deregister the images and their
snapshots, delete the App, and destroy the bootstrap's bucket and table.
