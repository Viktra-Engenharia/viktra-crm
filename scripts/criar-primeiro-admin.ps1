# Cria o primeiro usuário da Diretoria, a partir do computador do dono.
# A conexão com o banco é digitada escondida, vale só para esta execução e não fica no histórico.
$ErrorActionPreference = 'Stop'

$raiz = Split-Path -Parent $PSScriptRoot
$python = Join-Path $raiz '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $python)) {
    Write-Host "Não encontrei o Python do projeto em $python" -ForegroundColor Red
    exit 1
}

$nome = (Read-Host 'Nome da pessoa').Trim()
$usuario = (Read-Host 'Usuário para entrar (letras, números ou ponto)').Trim()
if (-not $nome -or -not $usuario) {
    Write-Host 'Nome e usuário são obrigatórios.' -ForegroundColor Red
    exit 1
}

$conexao = Read-Host 'Endereço de conexão do banco (não aparece na tela)' -AsSecureString
if ($conexao.Length -eq 0) {
    Write-Host 'Sem o endereço do banco não há o que fazer.' -ForegroundColor Red
    exit 1
}

$anterior = $env:DATABASE_URL
$codigo = 1
try {
    $ponteiro = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($conexao)
    try {
        $env:DATABASE_URL = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ponteiro).Trim()
    }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ponteiro)
    }
    & $python (Join-Path $raiz 'manage.py') create_first_admin "--name=$nome" "--username=$usuario"
    $codigo = $LASTEXITCODE
}
finally {
    if ($null -eq $anterior) {
        Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    }
    else {
        $env:DATABASE_URL = $anterior
    }
}
exit $codigo
