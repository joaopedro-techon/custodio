# Configuração inicial do Custódio no Windows. Rode no PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
# Idempotente: o que já estiver instalado é pulado pelo winget.

$pacotes = @(
  @{ id = 'GitHub.cli';            motivo = 'listar e clonar repositorios (gh)' },
  @{ id = 'Amazon.AWSCLI';         motivo = 'snapshot read-only da AWS' },
  @{ id = 'Python.Python.3.12';    motivo = 'scripts da skill drawio-skill' },
  @{ id = 'astral-sh.uv';          motivo = 'rodar o MCP da AWS (uvx)' },
  @{ id = 'JGraph.Draw';           motivo = 'exportar .drawio para PNG' }
)

foreach ($p in $pacotes) {
  Write-Host "==> $($p.id) - $($p.motivo)"
  winget install --id $p.id --exact --silent --accept-package-agreements --accept-source-agreements
}

Write-Host ''
Write-Host 'Feche e abra o terminal (para atualizar o PATH) e depois rode:'
Write-Host '  gh auth login'
Write-Host '  aws configure sso --profile custodio-auditoria'
Write-Host '  node scripts/instalar.mjs   (depois: cd ~/custodio)'
Write-Host '  node scripts/custodio.mjs doctor'
