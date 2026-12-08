#Requires -Version 7.0
param([string]$DockerContext = 'desktop-linux')

$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath("$PSScriptRoot/../..")
function Assert-RepoPath($path, $kind) {
    $relative = [IO.Path]::GetRelativePath($root, $path)
    if ([IO.Path]::IsPathRooted($relative) -or $relative -match '^\.\.(?:[/\\]|$)' -or
        !(Test-Path -LiteralPath $path -PathType $kind)) {
        throw "Missing or out-of-repository Full QA path: $path"
    }
}

# Use isolated, non-secret placeholders and bypass repo/default .env discovery.
$vars = @(
    'FULLQA_POSTGRES_PASSWORD', 'FULLQA_REPORTING_PASSWORD',
    'FULLQA_KEYCLOAK_ADMIN_PASSWORD', 'FULLQA_JWT_SECRET', 'FULLQA_MCP_CLIENT_SECRET',
    'FULLQA_PIPELINE_FINGERPRINT', 'FULLQA_PIPELINE_RULES_VERSION'
)
$original = @{}
$envFile = [System.IO.Path]::GetTempFileName()
try {
    foreach ($name in $vars) {
        $original[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, "validation-only-$name", 'Process')
    }
    foreach ($variant in 'Integral', 'Priority') {
        $compose = @('--context', $DockerContext, 'compose', '--project-name', 'trackflow-demo-fullqa', '--env-file', $envFile, '-f', "$PSScriptRoot/compose.yml")
        if ($variant -eq 'Priority') { $compose += @('-f', "$PSScriptRoot/priority.yml") }
        $rendered = docker @compose --profile jobs config --format json 2>$null
        if ($LASTEXITCODE -ne 0) { throw 'Compose configuration validation failed.' }
        $config = $rendered | ConvertFrom-Json -AsHashtable
        $project = 'trackflow-demo-fullqa'
        $net = $config.networks.default
        $access = $config.networks.access
        if ($config.name -ne $project -or !$net.internal -or $net.external -or
                $net.name -ne "$($project)_default" -or $config.networks.Count -ne 2 -or
                !$access -or $access.internal -or $access.external -or
                $access.driver -ne 'bridge' -or $access.name -ne "$($project)_access") {
            throw 'The project must use an internal network and its own access bridge.'
        }
    
        foreach ($pair in $config.volumes.GetEnumerator()) {
            if ($pair.Value.external -or $pair.Value.name -ne "$($project)_$($pair.Key)") {
                throw 'Every named volume must belong to Full QA.'
            }
        }
    
        $ports = @()
        foreach ($pair in $config.services.GetEnumerator()) {
            $attachedNetworks = ($pair.Value.networks.Keys | Sort-Object) -join ','
            switch ($pair.Key) {
                'gateway-access' { $expectedNetworks = 'access,default' }
                { $_ -in 'gateway', 'mcp' } { $expectedNetworks = '' }
                default { $expectedNetworks = 'default' }
            }
            if ($attachedNetworks -ne $expectedNetworks -or
                    ($pair.Key -notin 'gateway','mcp' -and $pair.Value.network_mode)) {
                throw "Unexpected network attachment for $($pair.Key)."
            }
            if ($pair.Value.build) {
                Assert-RepoPath $pair.Value.build.context Container
                Assert-RepoPath (Join-Path $pair.Value.build.context $pair.Value.build.dockerfile) Leaf
            }
            foreach ($mount in $pair.Value.volumes) {
                if ($mount.type -eq 'bind') {
                    if (!$mount.read_only) { throw 'All Full QA binds must be read-only.' }
                    Assert-RepoPath $mount.source Any
                }
            }
            foreach ($dependency in $pair.Value.depends_on.Keys) {
                if (!$config.services.Contains($dependency) -or
                    ($pair.Value.depends_on[$dependency].condition -eq 'service_healthy' -and
                    !$config.services[$dependency].healthcheck)) {
                    throw "Missing dependency or health check in $($pair.Key)."
                }
            }
            foreach ($port in $pair.Value.ports) {
                $ports += "$($pair.Key)|$($port.host_ip)|$($port.published)|$($port.target)|$($port.protocol)"
            }
            foreach ($key in 'DATABASE_URL', 'TRACKFLOW_REPORTING_DATABASE_URL', 'TRACKFLOW_PIPELINE_DATABASE_URL') {
                if (!$pair.Value.environment) { continue }
                $value = $pair.Value.environment[$key]
                if (!$value) { continue }
                $uri = [Uri]$value
                $hostAndPath = "$($uri.Host)$($uri.AbsolutePath)"
                $expected = if ($key -eq 'DATABASE_URL') { 'postgres/fullqa_operational' } else { 'report-db/fullqa_reporting' }
                if ($uri.Scheme -ne 'postgresql' -or $uri.Port -ne 5432 -or $hostAndPath -cne $expected) {
                    throw "Unexpected database destination in $($pair.Key)."
                }
            }
            $environment = $pair.Value.environment
            if ($environment.REDIS_URL -and $environment.REDIS_URL -cne 'redis://redis:6379/0') {
                throw 'The broker must belong to Full QA.'
            }
            if ($environment.FOUR_GEEKS_BASE_URL -and
                    ($environment.FOUR_GEEKS_BASE_URL -cne 'http://simulator:8080/v1' -or
                     $environment.FOUR_GEEKS_API_KEY -cne 'local-simulator-only')) {
                throw 'Only the local simulator is permitted.'
            }
        }
        if ($ports.Count -ne 1 -or $ports[0] -ne 'gateway-access|127.0.0.1|23012|23012|tcp' -or
                ($config.services['gateway-access'].depends_on.Keys -join ',') -ne 'gateway') {
            throw 'Only the access proxy for the internal QA gateway may be published.'
        }
        if ($config.services.worker.environment.RFP_RESPONSE_LLM_MODE -cne 'deterministic' -or
            $config.services.mcp.network_mode -cne 'service:api' -or
            $config.services.gateway.network_mode -cne 'service:api') {
            throw 'Unexpected worker mode or loopback namespace.'
        }
        if ($config.services.postgres.volumes[0].source -ne 'operational-data' -or
            $config.services['report-db'].volumes[0].source -ne 'reporting-data' -or
            $config.services.api.environment.QDRANT_URL -ne 'http://qdrant:6333') {
            throw 'Unexpected Full QA data targets.'
        }
        if ($variant -eq 'Priority') {
            $expected = @{
                api = 'postgres,simulator'
                gateway = 'api,backoffice'
                worker = 'postgres,redis,simulator'
            }
            foreach ($service in $expected.Keys) {
                if ((($config.services[$service].depends_on.Keys | Sort-Object) -join ',') -ne $expected[$service]) {
                    throw "Priority dependency set is incorrect for $service."
                }
            }
            foreach ($service in 'postgres','redis','simulator','api','backoffice','gateway','gateway-access','worker','rfp-relay','keycloak','mcp','qdrant') {
                if (!$config.services[$service].mem_limit -or !$config.services[$service].cpus) {
                    throw "Priority resource limits are missing for $service."
                }
            }
        } elseif (!$config.services.api.depends_on.Contains('report-db') -or
                  !$config.services.worker.depends_on.Contains('prefect')) {
            throw 'Integral dependencies are missing.'
        }
        "$variant Compose OK. $($config.services.Count) services, $($config.volumes.Count) private volumes, internal network and isolated loopback access."
    }
} finally {
    foreach ($name in $vars) {
        [Environment]::SetEnvironmentVariable($name, $original[$name], 'Process')
    }
    [IO.File]::Delete($envFile)
}
