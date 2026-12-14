# Guia: criando o Custódio 🐕‍🦺, um agente de segurança para Claude Code e Devin Desktop

> **Custódio**, o cão de guarda da plataforma. Fareja problemas em Java, arquitetura e AWS, late com evidência e nunca morde sem permissão.

Este guia faz duas coisas: **ensina** os conceitos (você nunca criou agent nem skill) e **documenta** o agente que já está pronto nesta pasta.

---

## 1. Primeiro, os conceitos (5 minutos)

Um "agente" **não é um arquivo só**. É o modelo mais tudo o que está em volta dele, o que o print 07 chama de *harness*:

| Peça | O que é | Analogia | No Custódio |
|---|---|---|---|
| **Regras** (`AGENTS.md` / `CLAUDE.md`) | Texto carregado **sempre** no início da conversa | Crachá + código de conduta | `AGENTS.md` (persona + 8 regras) |
| **Skill** (`SKILL.md`) | Instrução empacotada que o modelo carrega **só quando precisa** (ou quando você digita `/nome`) | Manual de procedimento na gaveta | `/custodio`, `custodio-autogrill` |
| **Subagente** (`agents/*.md`) | Outro "Claude" com prompt próprio e **contexto limpo**, que devolve só um resumo | Estagiário especialista | `farejador`, `auditor-negocio`, `revisor` |
| **Scripts** | Código comum, determinístico, que o agente chama | Ferramenta elétrica | `scripts/custodio.mjs` |
| **Hooks** | Script que o *harness* (não o modelo) roda antes/depois de cada ferramenta | Catraca do prédio | `scripts/hooks/guard.mjs` |
| **MCP** | Servidor que dá ferramentas novas ao modelo (ex.: consultar AWS) | Tomada para um aparelho externo | `.mcp.json` (AWS read-only) |
| **Permissões** | O que roda sem perguntar, o que pergunta, o que é proibido | Lista de acesso | `.claude/settings.json` |

**Regra de ouro:** o modelo decide *o que pensar*; o código decide *a ordem e as travas*. Por isso o Custódio tem muitos scripts.

### Anatomia de uma skill

```
.claude/skills/minha-skill/
├── SKILL.md          ← obrigatório
├── etapas/*.md       ← opcional: carregado sob demanda (economiza tokens)
└── scripts/          ← opcional
```

```markdown
---
name: minha-skill                    # vira o comando /minha-skill
description: O que faz e QUANDO usar # o modelo lê SÓ isto para decidir se carrega a skill
---
Instruções em Markdown...
```

A `description` é a parte mais importante: é o "anúncio" da skill. O corpo só é lido quando ela é usada (*progressive disclosure*).
Campo útil: `disable-model-invocation: true` faz a skill rodar só quando **você** digita `/nome` (é o caso do `grill-me`).

### Anatomia de um subagente

```markdown
---
name: custodio-revisor
description: Quando o agente principal deve chamá-lo
model: opus          # sonnet | opus | haiku
---
System prompt do subagente...
```

Ele **não vê** a conversa principal: recebe só o que você manda no pedido e devolve só a resposta final. É assim que se economiza contexto.

---

## 2. Os 8 prints explicados (e onde cada um aparece no Custódio)

| # | Padrão | Em uma frase | Onde o Custódio usa |
|---|---|---|---|
| 01 | **Single agent** | Um modelo + ferramentas + loop pensar→agir→observar. Comece por aqui. | A sessão principal que roda `/custodio` é um agente único com um loop limitado. |
| 02 | **Prompt chaining** | Etapas em ordem fixa, cada uma com entrada e saída claras e um **gate** entre elas. "Se a ordem é fixa, coloque no código." | **O coração do Custódio.** `custodio gate <n>` / `custodio concluir <n>` impedem pular etapas e validam os artefatos. |
| 03 | **Routing** | Um classificador barato manda cada pedido para o prompt/modelo certo. | Leve: os scripts filtram o que é determinístico (regex, JSON) e só o resto vai para o LLM. Achados `AWS-*`/`IAC-*`/`CODIGO-*` saem de script, achados `NEG-*`/`ARQ-*` saem do modelo. |
| 04 | **Parallelization** | Partes independentes rodam ao mesmo tempo, depois um merge. Limite o fan-out. | Etapa 3: até 6 `farejador` em paralelo (um por repo). Etapa 4: um `auditor-negocio` por sigla e um para as costuras entre siglas. `sync` clona 4 repos por vez. |
| 05 | **Orchestrator** | Um planejador divide o problema, workers trabalham em janelas limpas e devolvem **resumos**. | O agente principal orquestra; subagentes devolvem JSON curto e nunca código bruto. |
| 06 | **Evaluator-optimizer** | Gerador escreve, avaliador dá nota com critérios explícitos, repete até passar **ou até N rodadas**. | Etapa 6: implementação ⇄ `custodio-revisor` (Opus), nota 1–5 por critério, máx. 3 rodadas. |
| 07 | **Harness** | Poucas ferramentas, contexto curto e carregado sob demanda, hooks que bloqueiam o perigoso. | `AGENTS.md` curto, etapas carregadas sob demanda, hook `guard.mjs` bloqueia AWS de escrita, push e edição na develop. |
| 08 | **Evals** | Um conjunto fixo de tarefas reais com resposta conhecida; mede antes e depois de cada mudança. | `evals/`: repos e snapshot AWS com falhas plantadas + gabarito. `node scripts/evals/rodar.mjs` dá o score e registra em `evals/resultados.jsonl`. |

**Modelos nos prints:** Haiku = barato e rápido (classificar), Sonnet = trabalho do dia a dia (workers), Opus = planejar e avaliar. O Custódio usa Sonnet nos workers e Opus no revisor.

---

## 3. Arquitetura do Custódio

```
 você: /custodio
        │
        ▼
 ┌─────────────── agente principal (AGENTS.md + skill /custodio) ────────────────┐
 │  gate 1-2 ─► gate 3 ─────► gate 4 ─────► gate 5 ─► gate 6 ─────► gate 7 ─► gate 8│
 │  sync       inventario     aws-snapshot  backlog   branch        testes    commit │
 │  (script)   (script)       aws-avaliar   +auto-    ⇄ revisor     (mvn/     (script)│
 │             + farejador×N  estatico      grill     (Opus, ≤3x)   tf test)         │
 │             + draw.io      + auditor×sigla                                         │
 │                            consolidar                                              │
 └──────────────────────────────────────────────────────────────────────────────────┘
        │ toda ferramenta passa pelo hook guard.mjs (bloqueia AWS write, push, edição na develop)
        ▼
 ~/custodio/workspace/
 ├── repos/<sigla>/<tipo>/<repo>      ← clones (develop)
 ├── memoria/                        ← o que já foi entendido (não relê o que não mudou)
 └── saida/01-sync … 08-commits      ← artefatos, sempre no mesmo lugar
```

### As 8 etapas

| # | Etapa | Quem faz | Saída fixa |
|---|---|---|---|
| 1 | Descobrir repos pelo prefixo e clonar em `sigla/tipo` | script `sync` | `01-sync/sync.{json,md}` |
| 2 | `switch develop` + `pull --ff-only` (repo existente: só pull) | script `sync` | idem |
| 3 | Inventário, memória por repo, linha do tempo, desenhos | script `inventario` + `farejador` + skills draw.io | `03-plataforma/inventario.{json,md}`, `plataforma.drawio`, `jornada.drawio`, `regras-negocio.md` |
| 4 | Achados AWS, Terraform, Java, negócio, arquitetura | scripts + `auditor-negocio` + agente | `04-seguranca/achados.json`, `relatorio.md` (URGENTE × PLANEJAR) |
| 5 | Refinar em tarefas por sigla/repo com auto-grill | agente + `custodio-autogrill` | `05-refinamento/backlog.json`, `<sigla>.md` |
| 6 | Implementar na branch da tarefa | agente ⇄ `revisor` | `06-implementacao/<tarefa>.md` |
| 7 | Testes unitários / virtualizados (LocalStack, WireMock) / `terraform test` | agente | `07-testes/<tarefa>.md` |
| 8 | Commit em `feature/security-custodia-<sigla>-<tarefa>-<slug>` | script `commit` | `08-commits/commits.json` |

Exemplo de branch: `feature/security-custodia-sg2-001-limitar-valor-maximo-de-devolucao`.

---

## 4. Funciona nos dois: Claude Code e Devin Desktop

A pasta `.claude/` é a **fonte da verdade**. O Devin Desktop lê quase tudo dela nativamente:

| Peça | Claude Code lê | Devin Desktop lê | O que fizemos |
|---|---|---|---|
| Regras | `CLAUDE.md` | `AGENTS.md` (e também `CLAUDE.md`) | Conteúdo em `AGENTS.md`; `CLAUDE.md` só contém `@AGENTS.md` (import) |
| Skills | `.claude/skills/` | `.claude/skills/`, `.agents/skills/`, `.devin/skills/` | Tudo em `.claude/skills/` |
| Subagentes | `.claude/agents/` | `.devin/agents/`, `.agents/agents/` | `node scripts/sincronizar-devin.mjs` copia para `.devin/agents/` |
| MCP | `.mcp.json` | `.devin/mcp_config.json`, e importa `.mcp.json` | Só `.mcp.json` |
| Hooks | `.claude/settings.json` | `.devin/hooks.v1.json`, e importa `.claude/settings.json` | Os dois arquivos chamam o mesmo `guard.mjs` |

**Por que Node nos scripts?** É a única dependência que os dois ambientes já têm, roda igual em Windows/Mac/Linux e não precisa de `npm install`.

> Atenção: no Devin, os subagentes ainda são "experimentais". Se `/custodio` não conseguir chamar `custodio-farejador`, o agente principal pode fazer a mesma tarefa sozinho seguindo o arquivo `.claude/agents/custodio-farejador.md` (fica mais lento, mas funciona).

---

## 5. Instalação passo a passo

### 5.1 Ferramentas

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1   # gh, aws, python, uv, draw.io
```
Mac: `bash scripts/setup-mac-linux.sh`. Depois **feche e reabra o terminal**.

### 5.2 GitHub

```
gh auth login            # escolha HTTPS e login pelo navegador
gh repo list joaopedro-techon --limit 5   # teste
```

### 5.3 AWS (somente leitura)

Peça ao time de cloud um **permission set de SSO** com as políticas gerenciadas da AWS **`SecurityAudit`** e **`ViewOnlyAccess`**. Elas só leem. Mesmo que o agente erre, a AWS recusa qualquer escrita.

```
aws configure sso --profile custodio-auditoria
aws sso login --profile custodio-auditoria
aws sts get-caller-identity --profile custodio-auditoria
```
Mais de uma conta? Crie um perfil por conta e liste todos em `custodio.config.json → aws.perfis`.

**AWS CLI ou MCP?** Os dois estão configurados e têm papéis diferentes:
- **Script `aws-snapshot` (CLI)**: tira uma foto completa e repetível, e as regras rodam sobre ela. É o caminho principal: determinístico e barato em tokens.
- **MCP `aws-api` (`.mcp.json`)**: o agente faz perguntas pontuais ("quem usa essa role?"). Configurado com `READ_OPERATIONS_ONLY=true`. Precisa do `uv` instalado. A AWS já tem um servidor mais novo ("AWS MCP Server", via `mcp-proxy-for-aws-cli`), mas o modo somente-leitura dele não estava documentado com clareza; por isso usamos o `aws-api-mcp-server`. Reavalie no futuro.

### 5.4 Instalar na pasta padrão `~/custodio`

Duas pastas, com papéis diferentes:

| Pasta | Papel | Quem mexe |
|---|---|---|
| `D:\Projetos\agent_security` | **Fonte**: onde você edita skills, scripts e regras | Você, ao evoluir o agente |
| `~/custodio` (`C:\Users\<você>\custodio`) | **Onde o agente roda**: é sempre o mesmo lugar, em qualquer máquina | O instalador e o agente |

```
node scripts/instalar.mjs        # rode na pasta fonte; repita sempre que mudar algo nela
```

```
~/custodio/
├── AGENTS.md, CLAUDE.md, .mcp.json, .claude/, .devin/, scripts/, evals/, docs/   ← substituídos a cada instalação
├── custodio.config.json     ← criado na 1ª instalação; depois é SEU (nunca sobrescrito)
├── INSTALACAO.json          ← de onde e quando foi instalado
└── workspace/               ← o instalador NUNCA mexe aqui
    ├── repos/<sigla>/<tipo>/<repo>
    ├── memoria/
    └── saida/01-sync … 08-commits
```

Daqui em diante, **todos os comandos deste guia rodam dentro de `~/custodio`**.
Quer o workspace em outro disco (muitos repos)? Em `~/custodio/custodio.config.json` use `"workspace": "D:/custodio-workspace"` ou `"~/outro-lugar"`.

### 5.5 Configurar o Custódio

Edite **só** `~/custodio/custodio.config.json`:

```json
"github": { "fontes": ["https://github.com/joaopedro-techon/consultas*", "https://github.com/minha-org/itau-sg4-*"] },
"aws": { "perfis": [{ "nome": "custodio-auditoria", "regioes": ["sa-east-1", "us-east-1"] }] }
```

O `*` no fim significa "todos que começam com". Repos fora do padrão `itau-<sigla>-<tipo>-<nome>` vão para `repos/_sem-padrao/outros/`.

### 5.6 Verificar (dentro de `~/custodio`)

```
cd ~/custodio
node scripts/custodio.mjs doctor
node scripts/evals/rodar.mjs          # deve dar 100%
```

---

## 6. Usando

> Passo a passo completo, cenários, pontos de controle e solução de problemas: **[MANUAL.md](MANUAL.md)**.

| Onde | Como |
|---|---|
| Claude Code | `cd ~/custodio` → `claude` → `/custodio` (ou `/custodio ate 4` para só diagnosticar) |
| Devin Desktop | Abra a pasta `~/custodio` → no chat do agente: `/custodio` |

Comandos úteis no meio do caminho:

```
/custodio retomar          # continua de onde parou (o estado fica em memoria/estado.json)
/custodio etapa 4          # refaz só o relatório (o gate exige 1-3 concluídas)
node scripts/custodio.mjs estado
```

**Primeira execução** em muitos repos é cara (o farejador lê tudo). **As seguintes** só releem os repos cujo commit da develop mudou.

---

## 7. Memória: como ele economiza tokens

```
memoria/
├── estado.json            etapa atual da execução
├── pendentes.json         repos novos ou alterados (o farejador SÓ olha estes)
├── repos/<repo>.json      resumo de ~60 linhas + SHA analisado
├── timeline.md            linha do tempo: "sha antigo → sha novo + commits" por repo
├── supressoes.json        falsos positivos aprovados (id → motivo)
└── historico/<data>/      cópia dos achados de cada execução (tendência)
```

O ciclo: `inventario` compara o SHA atual de cada repo com o `shaAnalisado` da memória. Igual → usa o resumo pronto. Diferente → o farejador lê **só o diff** (`git diff antigo..novo`) e atualiza o resumo. Os desenhos e o relatório são feitos a partir dos resumos, nunca do código inteiro.

Os achados têm **id estável** (hash de regra + recurso). Assim o relatório mostra o que é `novo`, o que é `persistente` e o que foi `resolvido` desde a última vez.

---

## 8. Skills de terceiros instaladas

| Skill | Origem | Por quê | Observação |
|---|---|---|---|
| `grill-me` | mattpocock/skills | Você pediu | Ela **só chama** a skill `grilling`, que não vinha instalada, então instalei também. Só roda com `/grill-me` (é você quem é interrogado). |
| `grilling` | mattpocock/skills | Dependência do grill-me | Interroga **o humano**. |
| `custodio-autogrill` | **criada aqui** | Você quer que o agente se pergunte **e se responda** | Mesma mecânica do grilling (árvore de decisões, rodadas, fronteira), mas responde com evidência (✅ confirmada / ⚠️ assumida / ❓ aberta). Só as ❓ chegam ao time. |
| `aws-architecture-diagram` | awslabs/agent-plugins (oficial AWS) | Desenho técnico com ícones AWS4 a partir do Terraform | Gera `.drawio`. |
| `drawio-skill` | Agents365-ai/drawio-skill | Fluxogramas e raias (jornada de negócio) | Precisa de Python 3; PNG precisa do draw.io desktop. |
| Documentação | não encontrei skill madura no skills.sh | — | Criei `custodio/referencias/estilo-docs.md` (regras curtas de escrita objetiva). |

Para instalar outras: `npx skills add <repo> --skill <nome> -a claude-code`. Sempre **leia o SKILL.md e os scripts** antes, porque uma skill roda com as mesmas permissões do agente.

---

## 9. Segurança do próprio agente

Um agente de segurança com acesso a GitHub e AWS precisa de trava. São três camadas:

1. **IAM** (`SecurityAudit` + `ViewOnlyAccess`): a AWS recusa escrita mesmo que todo o resto falhe.
2. **Hook `guard.mjs`** (roda antes de toda ferramenta, nos dois ambientes) bloqueia:
   - `aws ... create-/delete-/put-/authorize-…` e `aws s3 rm|mv|sync|cp`
   - `terraform apply|destroy|import`
   - `git push` (qualquer um, enquanto `permitirPush=false`), push para main/master/develop, `--force`
   - edição de arquivo em repo que está na `develop`/`main` (obriga `custodio branch <tarefa>` antes)
   - leitura de `~/.aws/credentials`, `.env`, `id_rsa`, despejo de variáveis de ambiente
3. **Permissões** (`.claude/settings.json`): scripts do Custódio rodam sem perguntar; `git commit`/`git push` diretos perguntam; `terraform apply` é negado.

Os relatórios ficam em `workspace/`, que está no `.gitignore`. Eles contêm detalhes de vulnerabilidades: **não** suba essa pasta.

---

## 10. Evals: como saber se uma mudança melhorou ou piorou o agente

```
node scripts/evals/rodar.mjs
```

- `evals/fixtures/` tem um app Java (`itau-sg2-app-devolucao`, com devolução sem teto, SQL concatenado, CORS `*`, senha fixa), um Terraform (`itau-sg2-infra-devolucao`, com SG 22 aberto, bucket `Principal *`, IAM `*:*`, RDS público) e um snapshot AWS falso.
- `evals/esperado.json` lista o que **deve** ser achado e o que **não pode** ser achado (falsos positivos).
- Também testa o hook (bloqueia e libera o que deve) e o gate (não deixa pular etapa).
- Cada execução vai para `evals/resultados.jsonl`, que serve de histórico.

**Regra (print 08):** mudou uma regra, um prompt ou um script? Rode o eval antes e depois. Só fica a mudança que não baixa o score.

Para avaliar a parte do LLM (achar os 7 `NEG-*` plantados: limite de valor, estado, segregação, idempotência, falha aberta, titularidade e confiança no cliente), rode o `/custodio ate 4` apontando para a fixture e depois:
`node scripts/evals/rodar.mjs --com-agente ~/custodio/workspace/saida/04-seguranca/parciais/agente.json`.

---

## 11. Como evoluir

| Quero… | Faça |
|---|---|
| Nova regra AWS (ex.: Lambda URL pública) | Coletar em `aws.mjs → snapshot()`, regra em `avaliarSnapshot()`, caso no `evals/fixtures` + `esperado.json`, rodar eval |
| Nova regra Terraform/Java | Adicionar em `REGRAS_TF` / `REGRAS_CODIGO` de `estatico.mjs` + fixture + eval |
| Nova regra de negócio para o LLM procurar | Uma linha no catálogo `referencias/checklist-negocio.md` + um caso plantado na fixture e em `esperado.json` (`llm.deve`) |
| Novo especialista (ex.: Kafka) | Novo `.claude/agents/custodio-kafka.md`, citado na etapa certa, e depois `node scripts/sincronizar-devin.mjs` |
| Permitir push | `custodio.config.json → correcao.permitirPush: true` (o hook continua bloqueando push em develop/main e `--force`) |
| Falso positivo recorrente | `memoria/supressoes.json`: `{ "<id>": "motivo + evidência" }` |
| Rodar todo dia sozinho | No Claude Code: `/schedule` (agente na nuvem) ou um agendador do Windows chamando `claude -p "/custodio ate 4"` |

---

## 12. Mapa de arquivos

Mesma estrutura na fonte e em `~/custodio` (a fonte não tem `workspace/` nem `INSTALACAO.json`).

```
AGENTS.md                         persona + regras (Claude e Devin)
CLAUDE.md                         @AGENTS.md
custodio.config.json              ÚNICO arquivo que você edita no dia a dia
.mcp.json                         MCP AWS read-only
.claude/settings.json             permissões + hook (Claude; o Devin importa)
.devin/hooks.v1.json              hook (Devin)
.devin/agents/                    GERADO pelo sincronizar-devin.mjs
.claude/skills/custodio/          SKILL.md + etapas/ (1 arquivo por etapa) + referencias/
.claude/skills/custodio-autogrill/
.claude/agents/                   custodio-farejador, custodio-auditor-negocio, custodio-revisor
scripts/custodio.mjs              CLI única (sem argumento = ajuda)
scripts/lib/                      sync, inventario, aws, estatico, relatorio, fluxo, doctor
scripts/hooks/guard.mjs           trava de segurança
scripts/evals/rodar.mjs           eval
scripts/setup-*.{ps1,sh}          instala as ferramentas (gh, aws, python, uv, draw.io)
scripts/instalar.mjs              copia o agente da fonte para ~/custodio
evals/                            fixtures + gabarito + histórico
workspace/                        (só em ~/custodio, gitignored) repos, memória, saídas
```

---

## 13. Limitações conhecidas

- As regras de script são regex: são rápidas e explicáveis, mas não substituem SAST completo. Se o time aceitar, um próximo passo é plugar Semgrep, Checkov e Prowler como fontes extras em `parciais/`.
- Recursos AWS só ganham sigla por tag (`sigla`/`team`), pelo nome (`sg2-…`) ou pela correlação feita pelo agente. Ponha tags `sigla` nos recursos para melhorar.
- Repo sem `develop` é registrado e pulado. Criar a branch é decisão do time.
- Build Java com dependências privadas do JFrog precisa do `settings.xml` do Maven configurado na máquina; sem isso, o teste fica `NAO-APLICAVEL` (mas é escrito).

## Fontes

- Devin: [regras/AGENTS.md](https://docs.devin.ai/desktop/cascade/agents-md) · [extensibilidade (skills, subagentes, MCP, hooks)](https://docs.devin.ai/cli/extensibility)
- [mattpocock/skills (grill-me, grilling)](https://github.com/mattpocock/skills)
- [awslabs aws-architecture-diagram](https://skills.sh/awslabs/agent-plugins/aws-architecture-diagram) · [drawio-skill](https://github.com/Agents365-ai/drawio-skill)
- [AWS API MCP Server](https://awslabs.github.io/mcp/servers/aws-api-mcp-server) · [AWS MCP Server](https://docs.aws.amazon.com/agent-toolkit/latest/userguide/getting-started-aws-mcp-server.html)
