#Requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateSet('Validate', 'Build', 'StartDependencies', 'InitializeKnowledge', 'Start', 'Status', 'Logs', 'Stop')]
    [string]$Action,

    [ValidateSet('Knowledge', 'RFP', 'Support', 'Integral')]
    [string]$Scenario = 'Knowledge',

    [string]$EnvFile,
    [string]$DockerContext = 'desktop-linux'
)

$ErrorActionPreference = 'Stop'
if ($Action -eq 'Validate') {
    & "$PSScriptRoot/Validate-FullQA.ps1" -DockerContext $DockerContext
    return
}

if (!$EnvFile -or ![IO.Path]::IsPathFullyQualified($EnvFile)) {
    throw 'Pass an absolute path to the private Full QA environment file.'
}
$privateFile = Get-Item -LiteralPath $EnvFile
$root = [IO.Path]::GetFullPath("$PSScriptRoot/../..")
$relative = [IO.Path]::GetRelativePath($root, $privateFile.FullName)
if ($privateFile.PSIsContainer -or
    (![IO.Path]::IsPathRooted($relative) -and $relative -notmatch '^\.\.(?:[/\\]|$)')) {
    throw 'The private environment file must live outside this repository.'
}

$compose = @('--context', $DockerContext, 'compose', '--project-name', 'trackflow-demo-fullqa',
    '--env-file', $privateFile.FullName, '-f', "$PSScriptRoot/compose.yml")
if ($Scenario -ne 'Integral') { $compose += @('-f', "$PSScriptRoot/priority.yml") }
$compose += @('--profile', 'jobs')

$dependencies = @{
    Knowledge = @('postgres', 'simulator', 'qdrant')
    RFP = @('postgres', 'redis', 'simulator')
    Support = @('postgres', 'simulator', 'qdrant', 'keycloak')
    Integral = @('postgres', 'report-db', 'redis', 'qdrant', 'simulator', 'keycloak')
}
$apps = @{
    Knowledge = @('api', 'backoffice', 'gateway-access')
    RFP = @('api', 'backoffice', 'gateway-access', 'worker', 'rfp-relay')
    Support = @('api', 'backoffice', 'gateway-access', 'mcp')
    Integral = @('api', 'backoffice', 'gateway-access', 'mcp', 'prefect', 'worker', 'rfp-relay', 'reporting-relay')
}
$builds = @{
    Knowledge = @('backoffice')
    RFP = @('backoffice', 'worker')
    Support = @('backoffice', 'mcp')
    Integral = @('backoffice', 'mcp', 'worker')
}

function Invoke-Compose {
    docker @compose @args
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose $($args[0]) failed (exit $LASTEXITCODE)." }
}

# Process variables would override --env-file. Require explicit private input.
$variables = @('FULLQA_POSTGRES_PASSWORD', 'FULLQA_REPORTING_PASSWORD',
    'FULLQA_KEYCLOAK_ADMIN_PASSWORD', 'FULLQA_JWT_SECRET', 'FULLQA_MCP_CLIENT_SECRET',
    'FULLQA_PIPELINE_FINGERPRINT', 'FULLQA_PIPELINE_RULES_VERSION')
foreach ($name in $variables) {
    if ($null -ne [Environment]::GetEnvironmentVariable($name, 'Process')) {
        throw "Unset process variable $name before using the private environment file."
    }
}

switch ($Action) {
    'Build' {
        $images = @{
            api = 'trackflow-demo-fullqa-api:0345626'
            backoffice = 'trackflow-demo-fullqa-ui:0345626'
            mcp = 'trackflow-demo-fullqa-mcp:0345626'
            worker = 'trackflow-demo-fullqa-tasks:0345626'
        }
        $selected = @('api') + $builds[$Scenario]
        foreach ($service in $selected) {
            docker --context $DockerContext image inspect --format '{{.Id}}' $images[$service] *> $null
            if ($LASTEXITCODE -ne 0) { Invoke-Compose build $service }
        }
    }
    'StartDependencies' {
        $selected = $dependencies[$Scenario]
        Invoke-Compose up -d --wait --wait-timeout 120 --no-build --pull never @selected
    }
    'InitializeKnowledge' {
        if ($Scenario -ne 'Knowledge') { throw 'Select the Knowledge scenario for this initialization.' }
        if (Invoke-Compose ps --status running --quiet api) {
            throw 'The API must be stopped for the one-time manager seed.'
        }
        Invoke-Compose run --rm --no-deps --pull never --env PYTHONPATH=/app api python /qa/seed-knowledge-user.py
        Invoke-Compose run --rm --no-deps --pull never -T api python -m pipelines.rag
    }
    'Start' {
        $selected = $dependencies[$Scenario] + $apps[$Scenario]
        Invoke-Compose up -d --wait --wait-timeout 180 --no-build --pull never @selected
    }
    'Status' { Invoke-Compose ps --all }
    'Logs' { Invoke-Compose logs --tail 100 }
    'Stop' { Invoke-Compose stop }
}
