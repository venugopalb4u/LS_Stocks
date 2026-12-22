<#
 One-time setup of the LS Stocks API on Azure Container Apps (the same way LS Nursery runs), database on Neon.
 After this, every push that changes backend/ is built and deployed by GitHub Actions (.github/workflows/deploy-backend.yml).

 Needs:  az (Azure CLI, `az login`)   gh (GitHub CLI, `gh auth login`)   run from the repository root.

     $env:DATABASE_URL = Read-Host "Neon connection string"
     .\deploy\setup-container-app.ps1

 Order the script follows: create Azure resources -> save the GitHub secrets -> build the image on GitHub ->
 point the Container App at it -> set the API_URL variable and rebuild the website.
#>
param(
  [string]$NeonUrl = $env:DATABASE_URL,         # postgresql://user:pass@ep-xxx.neon.tech/LS_Stocks?sslmode=require
  [string]$DbSchema = "lsstocks",
  [string]$AppName = "ls-stocks-api",
  [string]$ResourceGroup = "ls-stocks-rg",
  [string]$Location = "centralindia",
  [string]$Site = "https://stox.venustechnosoft.com",
  [int]$MinReplicas = 0,                        # 0 = sleeps when idle (free grant, first call is slow, alert scan paused); 1 = always on (a few USD a month)
  [string]$Repo = ""                            # owner/name, found from git when empty
)
$ErrorActionPreference = "Stop"
# Run a command only to learn whether it succeeds. Windows PowerShell turns any text a native program writes to stderr
# (even the Azure CLI's harmless extension warnings) into an error when it is redirected, so errors are relaxed here.
function Probe([scriptblock]$cmd) {
  $old = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  try { & $cmd 1>$null 2>$null; return ($LASTEXITCODE -eq 0) } finally { $ErrorActionPreference = $old }
}
function Quiet([scriptblock]$cmd) {  # run a command and return its text output, ignoring stderr
  $old = $ErrorActionPreference; $ErrorActionPreference = "Continue"
  try { return (& $cmd 2>$null) } finally { $ErrorActionPreference = $old }
}
function Need($c, $hint) { if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "$c is not installed. $hint" } }
Need az "winget install Microsoft.AzureCLI"; Need gh "winget install GitHub.cli"
if (-not (Probe { az account show })) { throw "Run 'az login' first." }
# a real call, to catch a sign-in that still needs multi-factor authentication (error AADSTS50076)
if (-not (Probe { az group list --query "[0].name" })) {
  throw "Azure refused the request (probably multi-factor authentication). Run:  az logout   then   az login --tenant <your tenant id>   and approve the MFA prompt in the browser. Then run this script again."
}
if (-not (Probe { gh auth status })) { throw "Run 'gh auth login' first." }
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
if (-not $Repo) { $Repo = (gh repo view --json nameWithOwner -q .nameWithOwner) }
if (-not $NeonUrl) { $NeonUrl = Read-Host "Paste the Neon connection string" }
if ($NeonUrl -notmatch '^postgres(ql)?://') { throw "That is not a Postgres address (postgresql://...)." }
$owner, $repoName = $Repo.ToLower().Split("/")
$image = "ghcr.io/$owner/$repoName/ls-stocks-api"

# ---- 1. Azure: resource group, Container Apps environment, the app (a placeholder image until the first build) ----
az extension add --name containerapp --upgrade -o none
az provider register --namespace Microsoft.App --wait
az provider register --namespace Microsoft.OperationalInsights --wait
az group create -n $ResourceGroup -l $Location -o none
$envName = "$AppName-env"
if (-not (Probe { az containerapp env show -n $envName -g $ResourceGroup })) { az containerapp env create -n $envName -g $ResourceGroup -l $Location -o none }

$exists = Probe { az containerapp show -n $AppName -g $ResourceGroup }
if (-not $exists) {
  az containerapp create -n $AppName -g $ResourceGroup --environment $envName `
    --image mcr.microsoft.com/k8se/quickstart:latest --target-port 80 --ingress external `
    --min-replicas $MinReplicas --max-replicas 1 --cpu 0.5 --memory 1Gi -o none
}
az containerapp ingress update -n $AppName -g $ResourceGroup --target-port 8000 -o none
$fqdn = az containerapp show -n $AppName -g $ResourceGroup --query properties.configuration.ingress.fqdn -o tsv
$api = "https://$fqdn"

# secrets live in Azure only. AUTH_SECRET is made once and kept, so sign-ins survive new releases.
$authSecret = -join ((1..64) | ForEach-Object { '{0:x}' -f (Get-Random -Max 16) })
$have = Quiet { az containerapp secret list -n $AppName -g $ResourceGroup --query "[?name=='auth-secret'].name | [0]" -o tsv }
$secrets = @("database-url=$NeonUrl")
if (-not $have -or $have -eq "None") { $secrets += "auth-secret=$authSecret" }  # the CLI prints "None" for no match
az containerapp secret set -n $AppName -g $ResourceGroup --secrets $secrets -o none
$vars = @("DATABASE_URL=secretref:database-url", "AUTH_SECRET=secretref:auth-secret", "DB_SCHEMA=$DbSchema", "AUTH_REQUIRED=true",
          "CORS_ORIGINS=$Site", "API_URL=$api", "DATA_DIR=/tmp/lsdata")
# the Upstox read-only token (live MCX prices) from your local backend\.env, if you have one
$envFile = Join-Path $root "backend\.env"
if (Test-Path $envFile) {
  $line = Get-Content $envFile | Where-Object { $_ -match '^UPSTOX_ANALYTICS_TOKEN=.+' } | Select-Object -First 1
  if ($line) { az containerapp secret set -n $AppName -g $ResourceGroup --secrets "upstox-token=$($line.Split('=',2)[1])" -o none; $vars += "UPSTOX_ANALYTICS_TOKEN=secretref:upstox-token" }
}
# email (password-reset codes, alerts): SMTP settings from backend\.env, the password kept as a secret
if (Test-Path $envFile) {
  $smtp = @{}
  Get-Content $envFile | Where-Object { $_ -match '^SMTP_(HOST|PORT|USER|PASSWORD|FROM)=.+' } | ForEach-Object { $k, $v = $_.Split('=', 2); $smtp[$k] = $v }
  if ($smtp.SMTP_PASSWORD) {
    az containerapp secret set -n $AppName -g $ResourceGroup --secrets "smtp-password=$($smtp.SMTP_PASSWORD)" -o none
    $vars += "SMTP_PASSWORD=secretref:smtp-password"
    foreach ($k in "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_FROM") { if ($smtp[$k]) { $vars += "$k=$($smtp[$k])" } }
  }
}
# (the container keeps the placeholder image until the build exists; the settings apply to the next revision)
az containerapp update -n $AppName -g $ResourceGroup --set-env-vars $vars -o none
if ($LASTEXITCODE -ne 0) { throw "Could not set the app's settings (see the error above)." }

# ---- 2. GitHub: the secrets the workflow uses, as LS Nursery does ----
$subId = az account show --query id -o tsv
$sp = az ad sp create-for-rbac --name "$AppName-github" --role contributor --scopes "/subscriptions/$subId/resourceGroups/$ResourceGroup" --sdk-auth
$sp | gh secret set AZURE_CREDENTIALS --repo $Repo
gh secret set AZURE_CONTAINER_APP_NAME --repo $Repo --body $AppName
gh secret set AZURE_RESOURCE_GROUP --repo $Repo --body $ResourceGroup

# ---- 3. Build the image on GitHub, then point the app at it ----
Write-Host "Building the image on GitHub (a few minutes)..."
gh workflow run "Build and Deploy API to Azure Container Apps" --repo $Repo
Start-Sleep 15
$run = gh run list --repo $Repo --workflow "Build and Deploy API to Azure Container Apps" -L 1 --json databaseId -q ".[0].databaseId"
gh run watch $run --repo $Repo --exit-status
Write-Host @"

The first build created the image $image
It must be readable by Azure: GitHub > your profile > Packages > ls-stocks-api > Package settings > Change visibility > Public
(the image holds only the program code, no secrets; they are in Azure). Then press Enter here.
"@
Read-Host "Press Enter once the package is public"
az containerapp update -n $AppName -g $ResourceGroup --image "${image}:latest" -o none

# ---- 4. Check it, then point the website at it ----
Write-Host "Waiting for the API..."
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) { try { $ok = [bool](Invoke-RestMethod "$api/api/health" -TimeoutSec 30).ok } catch { Start-Sleep 10 } }
if ($ok) { Write-Host "API is up: $api/api/health" } else { Write-Warning "No answer yet. Log:  az containerapp logs show -n $AppName -g $ResourceGroup --follow" }
gh variable set API_URL --repo $Repo --body $api
gh workflow run "Azure Static Web Apps CI/CD" --repo $Repo
Write-Host "`nThe website is rebuilding with API_URL=$api. After it finishes, open $Site and sign in with your existing account."
