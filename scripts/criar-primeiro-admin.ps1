# Cria o primeiro usuário da Diretoria, a partir do computador do dono.
# A conexão com o banco é digitada escondida, vale só para esta execução e não fica no histórico.
# Se o Windows bloquear scripts (política Restricted), rode assim:
#   powershell -ExecutionPolicy Bypass -File scripts\criar-primeiro-admin.ps1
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
$ponteiro = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($conexao)
try {
    $endereco = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ponteiro).Trim()
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ponteiro)
}
# Vazio ou só com espaços faria o Django cair no banco local do .env.
if ($endereco -notmatch '^postgres(ql)?://') {
    Write-Host 'O endereço do banco precisa começar com postgres:// ou postgresql://.' -ForegroundColor Red
    exit 1
}

$anterior = $env:DATABASE_URL
$codigo = 1
try {
    $env:DATABASE_URL = $endereco
    & $python (Join-Path $raiz 'manage.py') create_first_admin "--name=$nome" "--username=$usuario"
    $codigo = $LASTEXITCODE
    if ($codigo -ne 0) {
        Write-Host 'Não deu certo. Confira se o endereço é o mesmo usado no Render. Na senha, símbolos como # ? / precisam estar codificados com % (percent-encoding).' -ForegroundColor Yellow
    }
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
