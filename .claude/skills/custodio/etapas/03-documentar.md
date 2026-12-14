# Etapa 3 — Documentar a plataforma

Objetivo: entender **o que cada repo faz e com quem conversa**, gravar isso na memória e desenhar a plataforma inteira.

## 3.1 Fatos (script)

```
node scripts/custodio.mjs gate 3
node scripts/custodio.mjs inventario
```
Gera `03-plataforma/inventario.{json,md}`, atualiza `memoria/timeline.md` e lista em `memoria/pendentes.json` os repos **novos ou que mudaram** desde a última análise.

## 3.2 Análise só dos pendentes (subagentes, padrão orquestrador)

Para cada repo de `pendentes.json`, em lotes de até 6 em paralelo, chame o subagente **`custodio-farejador`** passando: nome, caminho, sigla, tipo, e a lista `mudancas` (se houver, ele foca no diff).
Ele grava `memoria/rascunhos/<repo>.json`. Para cada um, rode:
```
node scripts/custodio.mjs memorizar <repo> workspace/memoria/rascunhos/<repo>.json
```
Repos sem mudança **não** são relidos: o resumo deles já está em `memoria/repos/<repo>.json`.

## 3.3 Visão da plataforma (você, só com memória + inventário)

Leia `memoria/repos/*.json` (resumos curtos) e `inventario.json`. **Não abra código aqui.**

| Arquivo | Conteúdo | Como |
|---|---|---|
| `plataforma.drawio` | Visão **técnica**: uma página por sigla + página "Plataforma" única com tudo. Filas SQS, tópicos SNS/Kafka, buckets, bancos, APIs, setas produtor→consumidor com o nome da fila/tópico. | Siga `.claude/skills/aws-architecture-diagram/SKILL.md` (modo A, ícones AWS4). Não pergunte confirmação ao humano: a confirmação é a memória. |
| `jornada.drawio` | Visão **de negócio**: fluxograma ponta a ponta da jornada do cliente, raias por sigla, losangos nas regras/decisões, pontos de controle marcados em vermelho onde **falta** regra. | Siga `.claude/skills/drawio-skill/SKILL.md` (preset swimlane/flowchart). |
| `regras-negocio.md` | Por fluxo (dos `fluxos` da memória): 1) tabela regra · onde (arquivo:linha) · ator · controle existente · lacuna; 2) lista de **invariantes** do fluxo; 3) **costuras**: cada passagem entre siglas com quem valida o quê. Não é só dinheiro: cadastro, consulta, aprovação, consentimento, jobs. | Use `referencias/checklist-negocio.md` (método invariante × perturbação) |

Se `python`/draw.io não estiverem instalados, gere o XML `.drawio` direto (as duas skills explicam o formato); só a exportação PNG fica pendente.

## 3.4 Fechar

`node scripts/custodio.mjs concluir 3`. Ele falha se algum repo não tiver memória para o SHA atual ou faltar artefato.
