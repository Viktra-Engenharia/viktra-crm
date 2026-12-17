# Backup diário do Viktra CRM

Todo dia às 03:00 (Brasília) o banco é copiado, criptografado com `age` e enviado ao Google Drive.
Ficam guardadas 30 cópias diárias e 12 mensais. Faça os passos abaixo **depois do primeiro deploy**
(o banco precisa já ter as tabelas do CRM).

## 1. Criar o repositório privado

1. No GitHub, na organização `Viktra-Engenharia`: **New repository**, nome `viktra-crm-backup`,
   marcado como **Private**, com README.
2. Copie para ele, nestes caminhos (**Add file → Create new file** e cole o conteúdo):

| Arquivo desta pasta | Caminho no repositório privado |
|---|---|
| `backup.sh`, `restore.sh`, `lib.sh` | `scripts/backup/` |
| `backup.yml` | `.github/workflows/backup.yml` |

Quando um desses arquivos mudar aqui, copie de novo.

## 2. Criar o par de chaves

No PowerShell do seu computador:

```powershell
winget install FiloSottile.age
# abra um PowerShell novo
age-keygen -o chave-backup.txt
```

- Aparece `Public key: age1...`. É a **chave pública** (vai para o GitHub no passo 4).
- O arquivo `chave-backup.txt` é a **chave privada**. Guarde o conteúdo inteiro no seu gerenciador
  de senhas **e** impresso em papel, num lugar seguro. Depois apague o arquivo.
- **Sem a chave privada nenhum backup pode ser aberto.** Ela não vai para o GitHub, nem para o
  Drive, nem por e-mail ou mensagem.

## 3. Autorizar o rclone no Google Drive

```powershell
winget install Rclone.Rclone
# abra um PowerShell novo
rclone config
```

Responda: `n` (novo) → nome `gdrive` → tipo `drive` → `client_id` e `client_secret` em branco →
escopo `drive.file` (o rclone só enxerga o que ele mesmo criar) → demais opções em branco → entre com
a conta Google da empresa no navegador → não é Shared Drive → confirme.

Depois rode `rclone config show gdrive` e copie **tudo**, a partir da linha `[gdrive]`. Isso dá
acesso ao Drive: cole só no secret do passo 4.

A pasta `viktra-crm-backup` é criada pelo próprio backup. Se você criou antes uma pasta vazia com
esse nome, apague-a para não ficar com duas.

## 4. Cadastrar os secrets

No repositório privado: **Settings → Secrets and variables → Actions → New repository secret**.

| Nome | Valor |
|---|---|
| `BACKUP_DATABASE_URL` | Supabase → **Connect** → **Session pooler**, com a senha no lugar, terminando em `?sslmode=require` |
| `AGE_RECIPIENT` | a chave pública (`age1...`) |
| `RCLONE_CONFIG` | o texto copiado no passo 3 |

Use o *Session pooler*: a conexão direta do Supabase não funciona a partir do GitHub.

## 5. Rodar uma vez à mão

**Actions → backup → Run workflow**. Deve terminar verde. Confira:

- no Drive, `viktra-crm-backup/daily` e `viktra-crm-backup/monthly` têm um arquivo `.dump.age`;
- no CRM, o aviso vermelho de backup sumiu.

Ative o e-mail de falha em **GitHub → Settings → Notifications → Actions**. O CRM também mostra o
aviso quando o último backup bom tem mais de 26 horas. Antes de uma mudança arriscada no banco,
rode o backup à mão do mesmo jeito.

## 6. Ensaio de restauração (antes de usar dados reais e a cada 3 meses)

No computador do escritório, com o Docker aberto e o container `viktra-crm-db` ligado:

1. Baixe do Drive o arquivo `.dump.age` mais recente.
2. Salve a chave privada em `chave-backup.txt` na sua pasta de usuário.
3. No **Git Bash**, na pasta do projeto (troque o nome do arquivo):

```bash
docker exec viktra-crm-db createdb -U postgres ensaio_restauracao
export PG_CONTAINER=viktra-crm-db
export RESTORE_DATABASE_URL=postgres://postgres@127.0.0.1:5432/ensaio_restauracao
export AGE_KEY_FILE="$HOME/chave-backup.txt"
bash scripts/backup/restore.sh "$HOME/Downloads/viktra-AAAA-MM-DDTHHMMSSZ.dump.age"
```

4. Compare as linhas por tabela com as que aparecem no fim do log daquele backup (em **Actions**).
5. Anote a data e o resultado no repositório **privado**.
6. Apague a cópia e a chave (os dados são reais):

```bash
docker exec viktra-crm-db dropdb -U postgres ensaio_restauracao
rm "$HOME/chave-backup.txt" "$HOME/Downloads/"viktra-*.dump.age
```

## Se o Supabase for perdido

Crie um projeto novo (mesma versão do PostgreSQL), desligue a *Data API*, e rode o `restore.sh` com
`RESTORE_DATABASE_URL` apontando para o *Session pooler* dele (com `?sslmode=require`). Sem
`PG_CONTAINER`, é preciso ter o cliente PostgreSQL 17 instalado; com `PG_CONTAINER`, o container faz
a conexão. Depois troque o `DATABASE_URL` no Render e o `BACKUP_DATABASE_URL` no GitHub.

O `restore.sh` só aceita banco vazio e, com a chave errada, não toca no destino.
