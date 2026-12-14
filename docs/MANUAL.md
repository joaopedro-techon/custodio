# Manual de uso do Custódio 🐕‍🦺

Este manual explica como **usar** o agente no dia a dia. Para saber como ele foi construído, veja o [GUIA.md](GUIA.md).

> **Regra de ouro:** tudo roda dentro de `~/custodio` (`C:\Users\<você>\custodio`). Você edita só o `custodio.config.json`. O resto é do instalador.

---

## Sumário

1. [O Custódio em 1 minuto](#1-o-custódio-em-1-minuto)
2. [Primeira vez: checklist de preparação](#2-primeira-vez-checklist-de-preparação)
3. [Configuração: cada campo explicado](#3-configuração-cada-campo-explicado)
4. [Como chamar o agente](#4-como-chamar-o-agente)
5. [Roteiros prontos (cenários comuns)](#5-roteiros-prontos)
6. [O que acontece em cada etapa e o que você faz](#6-etapa-por-etapa)
7. [Lendo os resultados](#7-lendo-os-resultados)
8. [Seu papel: os 4 pontos de controle humanos](#8-seu-papel-os-4-pontos-de-controle-humanos)
9. [Falso positivo: como suprimir](#9-falso-positivo-como-suprimir)
10. [Memória: rodar de novo sem gastar tokens](#10-memória-rodar-de-novo-sem-gastar-tokens)
11. [Referência da CLI](#11-referência-da-cli)
12. [Problemas comuns](#12-problemas-comuns)
13. [Atualizar o agente](#13-atualizar-o-agente)
14. [Perguntas frequentes](#14-perguntas-frequentes)

---

## 1. O Custódio em 1 minuto

| Você dá | Ele entrega |
|---|---|
| Prefixos de repositórios do GitHub | Os repos clonados e organizados por sigla e tipo, sempre na `develop` atualizada |
| Um perfil AWS **somente leitura** | Um retrato da conta e os achados de configuração (SG aberto, bucket público, role com `*`…) |
| Um comando: `/custodio` | Inventário, desenho da plataforma, jornada de negócio, relatório URGENTE/PLANEJAR, tarefas por sigla, correções testadas e commitadas em `feature/security-custodia-*` |

O que ele **nunca** faz: alterar nada na AWS, dar `push`, commitar na `develop`, `main` ou `master`, ou ler suas credenciais.

---

## 2. Primeira vez: checklist de preparação

Faça uma vez por máquina, na ordem:

| # | Passo | Comando | Pronto quando |
|---|---|---|---|
| 1 | Instalar ferramentas | `powershell -ExecutionPolicy Bypass -File D:\Projetos\agent_security\scripts\setup-windows.ps1` (Mac/Linux: `bash scripts/setup-mac-linux.sh`) | Feche e reabra o terminal; `gh --version` e `aws --version` respondem |
| 2 | Login no GitHub | `gh auth login` → GitHub.com → HTTPS → navegador | `gh auth status` mostra "Logged in" |
| 3 | Perfil AWS de auditoria | `aws configure sso --profile custodio-auditoria` (permission set `SecurityAudit` + `ViewOnlyAccess`) | `aws sts get-caller-identity --profile custodio-auditoria` mostra a conta |
| 4 | Instalar o agente | `cd D:\Projetos\agent_security` → `node scripts/instalar.mjs` | Existe `~/custodio/AGENTS.md` |
| 5 | Configurar | Edite `~/custodio/custodio.config.json` ([seção 3](#3-configuração-cada-campo-explicado)) | — |
| 6 | Diagnóstico | `cd ~/custodio` → `node scripts/custodio.mjs doctor` | Nenhuma linha `FALHA` |
| 7 | Autoteste | `node scripts/evals/rodar.mjs` | `100%` |

> Tem várias contas AWS? Crie um perfil SSO por conta (`custodio-auditoria-prod`, `custodio-auditoria-hml`…) e liste todos no config.
> O login SSO expira (geralmente em 8–12 h). Antes de cada execução: `aws sso login --profile custodio-auditoria`.

---

## 3. Configuração: cada campo explicado

Arquivo: `~/custodio/custodio.config.json`. O instalador cria esse arquivo na primeira vez e **nunca** o sobrescreve.

```json
{
  "workspace": "./workspace",
  "branchAlvo": "develop",
  "github": {
    "fontes": ["https://github.com/joaopedro-techon/consultas*"],
    "incluirArquivados": false,
    "limitePorOwner": 2000,
    "paralelismo": 4
  },
  "nomenclatura": {
    "regex": "^itau-(?<sigla>[a-z0-9]+)-(?<tipo>app|infra|dep)-(?<nome>.+)$",
    "pastaSemPadrao": "_sem-padrao"
  },
  "aws": {
    "perfis": [{ "nome": "custodio-auditoria", "regioes": ["sa-east-1", "us-east-1"] }],
    "portasCriticas": [22, 3389, 3306, 5432, 1433, 1521, 6379, 9092, 9200, 27017, 11211]
  },
  "correcao": { "prefixoBranch": "feature/security-custodia", "permitirPush": false }
}
```

| Campo | Para que serve | Quando mudar |
|---|---|---|
| `workspace` | Onde ficam os repos, a memória e a saída. Aceita `./`, `~/` ou um caminho absoluto | Muitos repos → outro disco: `"D:/custodio-workspace"` |
| `branchAlvo` | Branch que é analisada e serve de base para as correções | Times que usam `main` como integração |
| `github.fontes` | Lista de prefixos. `*` no fim quer dizer "todos que começam com" | Para incluir uma org ou sigla nova: `"https://github.com/minha-org/itau-sg4-*"` |
| `github.incluirArquivados` | Se clona os repos arquivados | Quase nunca |
| `github.limitePorOwner` | Teto de repos listados por owner | Orgs com mais de 2000 repos |
| `github.paralelismo` | Quantos clones/pulls rodam ao mesmo tempo | Rede lenta → 2; rede boa → 8 |
| `nomenclatura.regex` | Como extrair sigla e tipo do nome do repo | Se surgir um tipo novo (ex.: `lib`) |
| `nomenclatura.pastaSemPadrao` | Pasta para os repos fora do padrão | — |
| `aws.perfis[]` | Perfis do `~/.aws/config` e as regiões de cada um | Uma entrada por conta |
| `aws.portasCriticas` | Portas que, abertas para `0.0.0.0/0`, viram achado CRITICA | Para incluir portas internas (ex.: 8080) |
| `correcao.prefixoBranch` | Início do nome das branches de correção | Não mude sem combinar com o time |
| `correcao.permitirPush` | `false` = o agente nunca dá push (o hook bloqueia) | Recomendo manter `false` |

**Exemplos de onde cada repo vai parar:**

| Repo no GitHub | Pasta local |
|---|---|
| `itau-sg2-app-devolucao` | `workspace/repos/sg2/app/itau-sg2-app-devolucao` |
| `itau-sg2-infra-devolucao` | `workspace/repos/sg2/infra/itau-sg2-infra-devolucao` |
| `itau-la5-dep-commons-seguranca` | `workspace/repos/la5/dep/itau-la5-dep-commons-seguranca` |
| `consultas-api` (fora do padrão) | `workspace/repos/_sem-padrao/outros/consultas-api` |

Depois de editar, rode `node scripts/custodio.mjs doctor` para validar.

---

## 4. Como chamar o agente

### Claude Code

```
cd ~/custodio
claude
```
Depois, no chat: `/custodio` (com ou sem argumento).

### Devin Desktop

1. **File → Open Folder** → `C:\Users\<você>\custodio`
2. No chat do agente: `/custodio` (ou escreva "rode o custodio até a etapa 4")

### Argumentos

| Comando | O que faz | Use quando |
|---|---|---|
| `/custodio` ou `/custodio completo` | Etapas 1 → 8 | Auditoria com correção |
| `/custodio ate 4` | Etapas 1 → 4 e para | **Só diagnóstico** (o mais comum) |
| `/custodio ate 5` | Diagnóstico + backlog de tarefas por sigla | Para levar para o planejamento do time |
| `/custodio etapa 6` | Só a etapa 6 (o gate exige 1–5 concluídas) | Para continuar depois de aprovar o backlog |
| `/custodio retomar` | Continua da primeira etapa não concluída | A sessão caiu, o contexto acabou ou você parou no meio |

Também funciona em linguagem natural: "faça a auditoria de segurança só até o relatório".

---

## 5. Roteiros prontos

### 5.1 Primeira auditoria de uma plataforma

```
aws sso login --profile custodio-auditoria
cd ~/custodio && claude
> /custodio ate 4
```
- Demora mais na primeira vez, porque o farejador lê todos os repos.
- No fim, abra `workspace/saida/04-seguranca/relatorio.md` e os `.drawio` de `03-plataforma/`.
- Revise ([ponto de controle 1](#8-seu-papel-os-4-pontos-de-controle-humanos)) e depois: `/custodio etapa 5`.

### 5.2 Rodada semanal (incremental)

```
aws sso login --profile custodio-auditoria
cd ~/custodio && claude
> /custodio ate 4
```
- Igual à primeira, mas só os repos cuja `develop` mudou são relidos.
- No relatório, olhe a coluna **Status** (`novo` / `persistente`) e a seção **Resolvidos**.
- O que mudou em cada repo fica em `workspace/memoria/timeline.md`.

### 5.3 Corrigir os urgentes de uma sigla

```
> /custodio ate 5
```
1. Abra `workspace/saida/05-refinamento/<sigla>.md`. Responda as tarefas `bloqueada` (campo `bloqueio`) editando o `backlog.json`: ponha a resposta no `autogrill` e mude o status para `pronta`.
2. Tarefas que você **não** quer agora → `"status": "adiada"`.
3. `> /custodio etapa 6` → `etapa 7` → `etapa 8` (ou `/custodio retomar`).
4. Revise e faça o push você mesmo ([seção 8](#8-seu-papel-os-4-pontos-de-controle-humanos)).

### 5.4 Adicionar uma sigla nova

1. Inclua o prefixo em `github.fontes` (ex.: `"https://github.com/minha-org/itau-sf-*"`).
2. Se ela tem conta AWS própria, adicione o perfil em `aws.perfis`.
3. `/custodio ate 4`: só os repos novos são analisados; os outros vêm da memória.

### 5.5 Só ver o estado, sem chamar o LLM

```
cd ~/custodio
node scripts/custodio.mjs estado
```

---

## 6. Etapa por etapa

Cada etapa começa com `gate <n>` (que se recusa a liberar se a anterior não terminou) e termina com `concluir <n>` (que confere se os artefatos existem e estão no formato). O agente faz isso sozinho. Se ele travar, é aí que você vai olhar.

### Etapas 1 e 2: clonar, develop, pull

| | |
|---|---|
| Quem faz | O script `sync` (sem LLM) |
| O que acontece | Lista os repos das `fontes` via `gh`. O que falta é clonado. Em todos: `fetch` → `switch develop` → `pull --ff-only` |
| Saída | `01-sync/sync.md` (tabela por sigla/tipo/repo/status) e `sync.json` |
| Trava se | Algum repo terminar em `erro` |

| Status | Significado | O que fazer |
|---|---|---|
| `clonado` | Era novo e foi clonado | Nada |
| `atualizado` | A develop andou | Nada (vai entrar em `pendentes.json`) |
| `sem-mudancas` | A develop está igual | Nada |
| `sem-develop` | O repo não tem `develop` no remoto | Avise o time; o agente registra como pendência, não cria a branch |
| `ignorado-alteracoes-locais` | Há alteração não commitada na pasta local | Veja com `git -C <pasta> status`; descarte ou commite numa branch |
| `erro` | Falha de permissão, rede ou conflito | Leia a coluna `detalhe`, corrija e rode `/custodio retomar` |

### Etapa 3: documentar a plataforma

| | |
|---|---|
| Quem faz | Script `inventario` + subagente `custodio-farejador` (um por repo pendente, até 6 em paralelo) + o agente principal para os desenhos |
| O que acontece | Extrai fatos (filas SQS, tópicos Kafka/SNS, buckets, bancos, chamadas HTTP, versão do Java, recursos Terraform). Resume cada repo na memória. Desenha a plataforma |
| Saída (`03-plataforma/`) | `inventario.md`, `plataforma.drawio` (técnico, ícones AWS, uma página por sigla + a visão geral), `jornada.drawio` (fluxograma de negócio com raias por sigla; o que falta de regra fica em vermelho), `regras-negocio.md` |
| Trava se | Algum repo não tem resumo na memória para o commit atual, ou falta um artefato |

Abra os `.drawio` no draw.io desktop ou em <https://app.diagrams.net> (File → Open).

### Etapa 4: relatório de segurança

| | |
|---|---|
| Quem faz | Scripts `aws-snapshot`, `aws-avaliar`, `estatico`, `consolidar` + subagente `custodio-auditor-negocio` (um por sigla, mais um para as **costuras** entre siglas) + o agente principal (achados de arquitetura) |
| Fontes de achado | `AWS-*` (conta real), `IAC-*` (Terraform), `CODIGO-*` (Java/YAML), `NEG-*` (regras de negócio), `ARQ-*` (arquitetura) |
| Saída (`04-seguranca/`) | **`relatorio.md`**, `achados.json`, `analise.md`, **`invariantes.md`**, `parciais/`, `aws-snapshot/` |
| Trava se | Faltar `achados.json`, `relatorio.md`, `analise.md` ou `invariantes.md`, ou algum achado `NEG-*` vier sem `tipo`, `invariante` ou `cenario` |

**Como ele analisa as regras de negócio** (não é só dinheiro):

1. Para cada fluxo (cadastro, consulta, aprovação, consentimento, job batch, integração…), escreve os **invariantes**, isto é, o que tem de ser sempre verdade. Exemplos: "só o titular vê o próprio dado", "aprovador ≠ solicitante", "cada pedido é aprovado uma vez".
2. Aplica 10 **perturbações** a cada passo: repetir, concorrer, reordenar, pular etapa, valor extremo, trocar o ator, adulterar o campo, ausência (falha aberta?), tempo, falha no meio.
3. Onde um invariante quebra e o código confirma, vira achado. São dois tipos: **abuso** (alguém burla de propósito) e **imprevisto** (uma situação real que a regra não cobre, como o reenvio da SQS creditando duas vezes).
4. Um auditor extra olha as **costuras** entre siglas: quem valida o quê quando uma sigla passa uma mensagem para outra, e se uma confia numa validação que a outra não faz.

O catálogo completo (cerca de 30 regras `NEG-*` em 8 categorias: autorização, estado, repetição/concorrência, valores, tempo, falhas/mensageria, dados/LGPD, operação) fica em `.claude/skills/custodio/referencias/checklist-negocio.md`. O `invariantes.md` lista cada invariante como `quebrado`, `ok` ou `nao-verificado`: é o mapa do que já foi coberto.

Sem credencial AWS a etapa roda mesmo assim, só com código e Terraform, e o `analise.md` registra essa pendência.

### Etapa 5: refinar em tarefas

| | |
|---|---|
| Quem faz | O agente + a skill `custodio-autogrill` (ele se pergunta e se responde com evidência) |
| O que acontece | Achados URGENTE viram tarefas (1 tarefa = 1 repo + 1 mudança coerente). Os PLANEJAR entram como `adiada` |
| Saída (`05-refinamento/`) | `backlog.json` e um `<sigla>.md` por sigla, pronto para virar card |
| Trava se | Faltar campo obrigatório na tarefa ou ela citar um achado que não existe |

Status de uma tarefa:

| Status | Significado |
|---|---|
| `pronta` | Pode implementar |
| `bloqueada` | Há uma pergunta para o time no campo `bloqueio` |
| `adiada` | Fica para depois (PLANEJAR, ou decisão sua) |
| `implementada` | Corrigida na branch (etapa 6) |

### Etapa 6: implementar

| | |
|---|---|
| Quem faz | O agente (gerador) + o subagente `custodio-revisor` (avaliador, nota 1–5 por critério, no máximo 3 rodadas) |
| O que acontece | `custodio branch <id>` cria `feature/security-custodia-<sigla>-<nnn>-<slug>` a partir da develop. Ele implementa a menor mudança que atende os critérios |
| Saída | Código na branch + `06-implementacao/<id>.md` (mudanças e notas da revisão) |
| Trava se | Faltar o `.md` de alguma tarefa `implementada` |

Exemplo de branch: `feature/security-custodia-sg2-001-parametrizar-consulta-de-devolucao`.

### Etapa 7: testar

| Tipo de mudança | Teste |
|---|---|
| Regra de negócio Java | JUnit 5 nas bordas (limite-1, limite, limite+1, nulo, negativo) e MockMvc quando há endpoint |
| SQS/S3/SNS no código | Testcontainers + LocalStack (ou WireMock para HTTP) |
| Terraform | `terraform validate` + `terraform test` com `command = plan` |
| Propriedade/config | Teste de contexto Spring |

Saída: `07-testes/<id>.md` com `Resultado: PASSOU` ou `NAO-APLICAVEL` (com motivo, por exemplo quando uma dependência privada do JFrog não baixa).

### Etapa 8: commit

`custodio commit <id>` confere a branch, exige o arquivo de teste e faz o commit com mensagem padrão:

```
fix(security): Limitar valor máximo de devolução

Tarefa: SG2-001
Achados: NEG-LIMITE-VALOR-1a2b3c4d
Sigla: sg2
Relatório: workspace/saida/04-seguranca/relatorio.md
Gerado-por: custodio
```
O registro vai para `08-commits/commits.json`. **Não há push.**

---

## 7. Lendo os resultados

### Estrutura da saída

```
workspace/saida/
├── 01-sync/          sync.md · sync.json
├── 03-plataforma/    inventario.md · plataforma.drawio · jornada.drawio · regras-negocio.md
├── 04-seguranca/     relatorio.md ← COMECE AQUI · achados.json · analise.md · parciais/ · aws-snapshot/
├── 05-refinamento/   backlog.json · sg2.md · sg4.md …
├── 06-implementacao/ SG2-001.md …
├── 07-testes/        SG2-001.md …
└── 08-commits/       commits.json
```

### O `relatorio.md`

| Seção | O que tem |
|---|---|
| Contagem | Achados por severidade e prioridade |
| Análise do agente | 3–5 riscos sistêmicos, o que mudou, pendências (repos sem develop, perfil AWS sem acesso) |
| Tratar agora (URGENTE) | Tabela: ID · severidade · sigla/repo · recurso · achado · status (novo/persistente) |
| Planejar | O mesmo formato, para o que pode esperar |
| Detalhes | Por achado: recurso, tipo (abuso/imprevisto), invariante quebrado, cenário passo a passo, evidência (`arquivo:linha` ou ARN) e recomendação |
| Resolvidos | O que existia na execução anterior e sumiu |

### Campos de um achado

| Campo | Exemplo | Para que serve |
|---|---|---|
| `id` | `AWS-SG-ABERTO-3f9a1c2e` | É estável: o mesmo problema no mesmo recurso tem o mesmo id em todas as execuções |
| `origem` | `aws` · `iac` · `codigo` · `neg` · `arq` | De onde veio |
| `severidade` | `CRITICA` · `ALTA` · `MEDIA` · `BAIXA` | O impacto |
| `prioridade` | `URGENTE` · `PLANEJAR` | Quando tratar |
| `status` | `novo` · `persistente` | Se apareceu agora ou já estava lá |
| `evidencia` | `DevolucaoService.java:42 — creditar(valor) sem teto` | A prova. Valores de segredo **nunca** aparecem |

**URGENTE** = CRITICA ou ALTA explorável agora: exposto à internet, envolve dinheiro, dado pessoal ou credencial. **PLANEJAR** = o resto.

---

## 8. Seu papel: os 4 pontos de controle humanos

O agente é autônomo entre esses pontos. Neles, a decisão é sua.

| # | Quando | O que revisar | Ação |
|---|---|---|---|
| 1 | Fim da etapa 4 | `relatorio.md`: algum URGENTE é falso positivo? Alguma severidade está errada? | Suprima ([seção 9](#9-falso-positivo-como-suprimir)) ou peça: "rebaixe X para PLANEJAR porque…" |
| 2 | Fim da etapa 5 | `05-refinamento/<sigla>.md`: as tarefas fazem sentido? E os valores de negócio (ex.: teto de devolução)? | Responda os `bloqueio`, ajuste o status no `backlog.json` |
| 3 | Fim da etapa 8 | O diff de cada branch | `git -C <repo> diff develop..<branch>` |
| 4 | Push e PR | **Sempre você**, no seu terminal (fora do agente) | Veja abaixo |

```
cd ~/custodio/workspace/repos/sg2/app/itau-sg2-app-devolucao
git log --oneline develop..HEAD
git push -u origin feature/security-custodia-sg2-001-parametrizar-consulta-de-devolucao
gh pr create --base develop --fill
```

> Não peça para o agente dar push: o hook vai bloquear (`permitirPush: false`). Isso é proposital.

---

## 9. Falso positivo: como suprimir

Edite `workspace/memoria/supressoes.json`:

```json
{
  "AWS-SG-ABERTO-3f9a1c2e": "SG do bastion: porta 22 liberada só via SSM, regra 0.0.0.0/0 é legado sem instância. Ticket SEC-123.",
  "CODIGO-SENHA-FIXA-77ab01cd": "Senha de banco H2 em memória usada só em profile local."
}
```

- A chave é o `id` do achado e o valor é o **motivo com evidência**.
- Na próxima consolidação o achado sai do relatório e vai para a lista de suprimidos em `achados.json`.
- Como o id é estável, a supressão vale para sempre enquanto o recurso não mudar.
- Também dá para pedir ao agente: "o achado X é falso positivo porque Y, registre a supressão".

---

## 10. Memória: rodar de novo sem gastar tokens

```
workspace/memoria/
├── estado.json        em que etapa a execução está
├── pendentes.json     repos novos ou alterados (só estes são relidos)
├── repos/<repo>.json  resumo de cada repo + o SHA analisado
├── timeline.md        histórico: "sha antigo → sha novo + commits" por repo
├── supressoes.json    falsos positivos aprovados
└── historico/<data>/  achados de cada execução (para ver a tendência)
```

| Quero… | Faça |
|---|---|
| Começar uma execução nova do zero (etapas) | `node scripts/custodio.mjs iniciar`. Ele só zera as etapas; a memória fica |
| Forçar a reanálise de **um** repo | Apague `workspace/memoria/repos/<repo>.json` |
| Forçar a reanálise de **tudo** | Apague `workspace/memoria/repos/` (a primeira execução volta a ser cara) |
| Ver o que mudou na plataforma | Leia `workspace/memoria/timeline.md` |
| Comparar com o mês passado | `workspace/memoria/historico/<data>/achados.json` |

Não apague `supressoes.json` nem `historico/`.

---

## 11. Referência da CLI

Todos os comandos rodam em `~/custodio` como `node scripts/custodio.mjs <comando>`. São determinísticos e não usam LLM. Você pode rodar qualquer um à mão.

| Comando | Etapa | O que faz |
|---|---|---|
| `doctor` | — | Verifica ferramentas, login e config. Só lê |
| `iniciar` | — | Abre uma execução nova |
| `estado` | — | Mostra as etapas concluídas e a próxima |
| `gate <n>` | todas | Libera a etapa n (falha com código 2 se a anterior não acabou) |
| `concluir <n>` | todas | Valida os artefatos e marca a etapa como concluída |
| `sync` | 1–2 | Descobre, clona, troca para a develop, dá pull |
| `inventario` | 3 | Fatos dos repos + `pendentes.json` + `timeline.md` |
| `memorizar <repo> <json>` | 3 | Grava o resumo de um repo na memória |
| `aws-snapshot` | 4 | Retrato somente leitura da AWS |
| `aws-avaliar` | 4 | Regras sobre o retrato → `parciais/aws.json` |
| `estatico` | 4 | Regras em Terraform e Java → `parciais/estatico.json` |
| `consolidar` | 4 | Junta tudo → `achados.json` + `relatorio.md` |
| `branch <id>` | 6 | Cria a branch da tarefa a partir da develop |
| `commit <id>` | 8 | Commit padronizado e registrado |

Exemplo, para ter um diagnóstico **sem LLM** (só scripts, sem regras de negócio):

```
node scripts/custodio.mjs iniciar
node scripts/custodio.mjs sync
node scripts/custodio.mjs aws-snapshot
node scripts/custodio.mjs aws-avaliar
node scripts/custodio.mjs estatico
node scripts/custodio.mjs consolidar
```

---

## 12. Problemas comuns

| Sintoma | Causa provável | Solução |
|---|---|---|
| `doctor`: FALHA gh/aws | Não está instalado ou o terminal é antigo | Rode o `setup-windows.ps1` e **reabra** o terminal |
| `doctor`: AVISO perfil AWS | O SSO expirou | `aws sso login --profile custodio-auditoria` |
| `sync`: `erro` com "Repository not found" | O token do `gh` não vê a org (SSO da org) | `gh auth refresh -h github.com -s read:org` e autorize a org no GitHub |
| `sync`: `erro` em `pull --ff-only` | A develop local divergiu do remoto | `git -C <pasta> reset --hard origin/develop` (confira antes que não há nada seu ali) |
| `gate` diz "etapa N não concluída" | Você pulou uma etapa | `/custodio retomar` |
| `concluir 3` reclama de repo sem memória | O farejador falhou nele | Peça "rode o farejador no repo X e memorize" |
| O agente diz "bloqueado pelo hook" ao editar | O repo ainda está na develop | Correto: ele precisa rodar `custodio branch <id>` antes |
| O agente diz "bloqueado pelo hook" em `aws ...` | O comando altera a AWS | Correto: o Custódio é somente leitura |
| O `.drawio` não abre | XML inválido gerado pelo LLM | Peça "valide e regenere o plataforma.drawio" |
| `aws-snapshot` muito lento | Muitas regiões ou recursos | Reduza `regioes` no config para as que você usa |
| O Devin não mostra `/custodio` | As skills não foram indexadas | Reabra a pasta; em Customize → Skills confira se aparece `custodio` |

---

## 13. Atualizar o agente

O código-fonte fica em `D:\Projetos\agent_security`. Depois de mudar qualquer coisa ali:

```
cd D:\Projetos\agent_security
node scripts/evals/rodar.mjs       # tem que continuar 100%
node scripts/instalar.mjs          # copia para ~/custodio
```

O instalador **não** mexe no seu `custodio.config.json` nem no `workspace/`: repos, memória e relatórios ficam como estão.

---

## 14. Perguntas frequentes

**Ele pode estragar algo na AWS?**
Não. São três travas independentes: a permissão IAM é só leitura, o hook bloqueia os verbos de escrita, e o MCP roda com `READ_OPERATIONS_ONLY=true`.

**Ele pode subir código sem eu ver?**
Não. Ele não dá push (o hook bloqueia), não commita na develop, e cada commit passa por teste e pelo revisor.

**Posso commitar a pasta `workspace/` em algum lugar?**
Não. Ela contém detalhes de vulnerabilidades e já está no `.gitignore`. Para compartilhar, mande só o `relatorio.md`, e por um canal restrito.

**Quanto custa uma execução?**
A primeira é proporcional ao número de repos, porque o farejador lê todos. As seguintes custam proporcionalmente ao que mudou. As etapas 1, 2 e os achados determinísticos da 4 não usam LLM.

**O valor do teto (ex.: devolução máxima) quem decide?**
O time de negócio. O agente propõe um valor com base em evidência, deixa configurável e marca no `autogrill` que o time precisa confirmar.

**Funciona com repos que não seguem `itau-<sigla>-<tipo>-<nome>`?**
Sim. Eles vão para `_sem-padrao/outros/` e são analisados normalmente, mas sem sigla. O agente tenta inferir a sigla pelo nome dos recursos.
