# SCRUM-91 (T-14): Windows version of provision-azure.sh. Same result: creates the Azure storage for the off-cluster
# copies of the nightly backups and seals one Secret backup-offsite per environment.
# Usage (PowerShell, from the repository root):
#   powershell -ExecutionPolicy Bypass -File infra\backup\provision-azure.ps1 <storage-account> [-ResourceGroup escala-backups] [-Location westeurope] [-Cert <file>] [-Force]
# -Cert: the sealed-secrets controller's public certificate, to seal without access to the cluster. Fetch it on the VM
# (it is public, not a secret):
#   ssh <vm> "sudo kubeseal --kubeconfig /etc/rancher/k3s/k3s.yaml --controller-name sealed-secrets --controller-namespace kube-system --fetch-cert" > sealed-secrets.pem
# Without -Cert, kubeseal asks the cluster kubectl points at.
# Creates (idempotent): the resource group, a StorageV2 account (Standard LRS, Hot, HTTPS and TLS 1.2 only, no public
# access; encrypted at rest by Azure) and the private containers escala-dev, escala-qa, escala-prod. For each environment
# it makes a SAS valid only for its container (read, create, write, delete, list; HTTPS; one year), seals it into
# infra\k8s\<env>\shared\sealed-secret-backup-offsite.yaml and lists that file in the environment's kustomization.yaml.
# The account key and the SAS stay in memory: never in a file, an argument of a command, a log or the screen.
# Existing sealed files are KEPT; -Force reseals all three with new tokens (renewal before the year ends, or a leak:
# then first run "az storage account keys renew -g <group> -n <account> --key primary", which revokes every old token).
# Needs: az (logged in: az login), kubeseal.exe on PATH.
param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidatePattern('^[a-z0-9]{3,24}$')]
  [string]$StorageAccount,
  [string]$ResourceGroup = 'escala-backups',
  [string]$Location = 'westeurope',
  [string]$Cert,
  [switch]$Force
)
$ErrorActionPreference = 'Stop'
$base = Join-Path $PSScriptRoot '..\k8s'
$utf8 = New-Object Text.UTF8Encoding $false

# Windows PowerShell 5.1 turns any line a native command writes to stderr (az warnings, "not found") into a
# terminating error when $ErrorActionPreference is Stop, so native commands run with Continue and are judged by
# their exit code. stdout and stderr are kept apart: stdout is the result (a key or a token), stderr is shown.
function Invoke-Native([string]$exe, [object[]]$exeArgs, $stdin) {
  $ErrorActionPreference = 'Continue'
  $all = if ($null -ne $stdin) { $stdin | & $exe @exeArgs 2>&1 } else { & $exe @exeArgs 2>&1 }
  $code = $LASTEXITCODE
  $out = @($all | Where-Object { $_ -isnot [Management.Automation.ErrorRecord] })
  $err = @($all | Where-Object { $_ -is [Management.Automation.ErrorRecord] })
  [pscustomobject]@{ Code = $code; Out = $out; Err = ($err | ForEach-Object { $_.ToString() }) -join "`n" }
}

function Invoke-Az {
  $r = Invoke-Native 'az' $args $null
  if ($r.Code -ne 0) { Write-Host $r.Err; throw "az $($args[0..2] -join ' ') failed" }
  $r.Out
}

function New-Sealed([string]$namespace, [string]$containerUrl, [string]$sas) {
  $b64 = { param($s) [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($s)) }
  $secret = @"
apiVersion: v1
kind: Secret
metadata:
  name: backup-offsite
  namespace: $namespace
type: Opaque
data:
  container-url: $(& $b64 $containerUrl)
  sas: $(& $b64 $sas)
"@
  $kargs = if ($Cert) { @('--cert', $Cert) } else { @('--controller-name', 'sealed-secrets', '--controller-namespace', 'kube-system') }
  $r = Invoke-Native 'kubeseal' ($kargs + @('--format', 'yaml')) $secret
  if ($r.Code -ne 0) { Write-Host $r.Err; throw "kubeseal failed for $namespace" }
  ($r.Out -join "`n")
}

if ($Cert) { $Cert = (Resolve-Path $Cert).Path }
Invoke-Az account show --query '{subscription:name, user:user.name}' -o table
Invoke-Az group create -n $ResourceGroup -l $Location -o none | Out-Null
$found = Invoke-Az storage account list -g $ResourceGroup --query "[?name=='$StorageAccount'] | length(@)" -o tsv
if ("$found".Trim() -ne '1') {
  Invoke-Az storage account create -n $StorageAccount -g $ResourceGroup -l $Location `
    --sku Standard_LRS --kind StorageV2 --access-tier Hot `
    --https-only true --min-tls-version TLS1_2 --allow-blob-public-access false -o none | Out-Null
  Write-Host "created storage account $StorageAccount ($ResourceGroup, $Location)"
}

$expiry = [DateTime]::UtcNow.AddYears(1).ToString('yyyy-MM-ddTHH:mmZ')
try {
  $env:AZURE_STORAGE_KEY = Invoke-Az storage account keys list -n $StorageAccount -g $ResourceGroup --query '[0].value' -o tsv
  foreach ($envName in 'dev', 'qa', 'prod') {
    $container = "escala-$envName"
    Invoke-Az storage container create -n $container --account-name $StorageAccount --public-access off -o none | Out-Null
    $rel = "$envName\shared\sealed-secret-backup-offsite.yaml"
    $file = Join-Path $base $rel
    if ((Test-Path $file) -and -not $Force) {
      Write-Host "kept    $rel"
    } else {
      $sas = Invoke-Az storage container generate-sas -n $container --account-name $StorageAccount `
        --permissions rcwdl --expiry $expiry --https-only -o tsv
      $yaml = New-Sealed "escala-$envName" "https://$StorageAccount.blob.core.windows.net/$container" ($sas -join '').Trim()
      $sas = $null
      [IO.File]::WriteAllText($file, $yaml + "`n", $utf8)
      Write-Host "sealed  $rel (token valid until $($expiry.Substring(0, 10)))"
    }
    $kustomization = Join-Path $base "$envName\kustomization.yaml"
    $text = [IO.File]::ReadAllText($kustomization)
    if ($text -notmatch 'shared/sealed-secret-backup-offsite\.yaml') {
      $rx = [regex]'(?m)^(  - shared/sealed-secret\.yaml[^\r\n]*)(\r?\n)'
      if (-not $rx.IsMatch($text)) { throw "shared/sealed-secret.yaml not found in $kustomization" }
      $text = $rx.Replace($text, '$1$2  - shared/sealed-secret-backup-offsite.yaml   # generated by infra/backup/provision-azure (.ps1 / .sh)$2', 1)
      [IO.File]::WriteAllText($kustomization, $text, $utf8)
      Write-Host "listed  $rel in $envName\kustomization.yaml"
    }
  }
} finally {
  Remove-Item Env:AZURE_STORAGE_KEY -ErrorAction SilentlyContinue
}
Write-Host 'Done. Commit the three sealed-secret-backup-offsite.yaml files and the kustomizations; then run each backup job'
Write-Host 'once (docs/operations/deployment-and-operations.md, Backups outside the cluster).'
