# Formato de achado (`parciais/agente.json`)

Array JSON. Campos obrigatórios:

| Campo | Valor |
|---|---|
| `id` | `<REGRA>-<8 hex>` estável: mesmo problema no mesmo recurso = mesmo id em toda execução. Gere o sufixo com os 8 primeiros hex do SHA-256 de `"<REGRA>|<recurso>"` (`node -e "console.log(require('crypto').createHash('sha256').update('NEG-LIMITE-VALOR|itau-sg2-app-devolucao:DevolucaoService.creditar').digest('hex').slice(0,8))"`). |
| `regra` | `NEG-*` (negócio), `ARQ-*` (arquitetura). Ex.: `NEG-LIMITE-VALOR`, `NEG-IDEMPOTENCIA`, `ARQ-FILA-SEM-DLQ`. |
| `origem` | `neg` ou `arq` |
| `severidade` | `CRITICA` · `ALTA` · `MEDIA` · `BAIXA` |
| `prioridade` | `URGENTE` · `PLANEJAR` |
| `recurso` | `repo:Classe.metodo` ou ARN |
| `titulo` | ≤ 80 caracteres, afirmativo |
| `evidencia` | `arquivo:linha` + trecho curto. Nunca valores de segredo. |
| `recomendacao` | 1–2 frases, acionável |
| `sigla`, `repo` | dono |

Campos extras (obrigatórios nos achados `NEG-*`, opcionais nos `ARQ-*`):

| Campo | Valor |
|---|---|
| `tipo` | `abuso` (alguém burla de propósito) · `imprevisto` (situação real não prevista) |
| `invariante` | O que deveria ser sempre verdade e quebra. Ex.: "só devolução PENDENTE pode ser aprovada" |
| `cenario` | Passo a passo curto e reproduzível: ator → ação → resultado |

Catálogo de regras `NEG-*`: `referencias/checklist-negocio.md`.

Severidade de negócio: **CRITICA** = perda financeira ou de dados sem limite, tomada de conta, fraude trivial · **ALTA** = dado ou operação de outro cliente, quebra de segregação, efeito duplicado em fluxo sensível · **MEDIA** = abuso que exige condição específica, imprevisto com impacto operacional · **BAIXA** = endurecimento.
