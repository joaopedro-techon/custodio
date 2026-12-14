# Catálogo de falhas de lógica de negócio

Dinheiro é só um caso. Vale para **qualquer regra** do fluxo funcional: cadastro, consulta, aprovação, limite de crédito, onboarding, notificação, benefício, consentimento, integração entre siglas, job batch.

Dois tipos de achado:
- **abuso**: alguém de propósito burla a regra (cliente, parceiro, funcionário, sistema comprometido).
- **imprevisto**: ninguém ataca, mas uma situação real (reenvio, timeout, ordem trocada, fuso, dado vazio) gera um resultado que a regra não previa.

## Método: invariante × perturbação

1. **Liste os invariantes** de cada fluxo: o que precisa ser verdade **sempre**. Exemplos: "cada pedido é aprovado uma única vez", "só o titular vê o próprio extrato", "a soma dos estornos ≤ valor pago", "cliente bloqueado não opera", "aprovador ≠ solicitante".
2. **Aplique as 10 perturbações** a cada passo do fluxo e pergunte se o invariante continua de pé:

| # | Perturbação | Pergunta |
|---|---|---|
| 1 | Repetir | E se a mesma requisição ou mensagem chegar 2, 10, 1000 vezes? |
| 2 | Concorrer | E se duas chegarem no mesmo milissegundo? (verifica-depois-usa, sem lock ou versão) |
| 3 | Reordenar | E se o evento B chegar antes do A? E se chegar uma versão antiga depois da nova? |
| 4 | Pular | Dá para chamar o passo final sem passar pelos anteriores (validação, OTP, KYC, aprovação)? |
| 5 | Extremo | Valor ou quantidade 0, negativo, máximo, gigante, decimal longo, lista vazia, lista com 1 milhão, texto de 10 MB, Unicode estranho |
| 6 | Trocar o ator | Outro cliente, outro perfil, parceiro, o próprio solicitante aprovando, usuário bloqueado ou excluído, token expirado |
| 7 | Adulterar | E se quem chama mandar o campo que o servidor deveria calcular (preço, status, papel, `clienteId`, taxa, limite)? |
| 8 | Ausência | Campo nulo, cabeçalho faltando, config vazia, dependência fora do ar: **falha fechada ou aberta**? |
| 9 | Tempo | Antes de abrir, depois do prazo, virada de dia/mês, fuso, horário de verão, feriado, relógio do cliente, expiração |
| 10 | Falha no meio | Passo 1 gravou e o passo 2 falhou: há compensação? Retentativa repete o efeito? |

3. **Siga a costura entre sistemas.** Regra "garantida pelo outro sistema" vale só se o outro sistema realmente garante. Abra os dois lados.

## Catálogo de regras (use estes ids)

### A. Identidade e autorização
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-TITULARIDADE` | Acessa ou altera um recurso de outro cliente (IDOR/BOLA) | `GET /contratos/{id}` sem comparar com o titular do token |
| `NEG-FUNCAO` | Perfil comum chega a uma função de outro perfil (BFLA) | Endpoint `/admin/reprocessar` só "escondido" no front |
| `NEG-ATRIBUICAO-MASSA` | O corpo da requisição preenche campos protegidos | DTO aceita `status`, `perfil`, `limiteAprovado` |
| `NEG-CONFIANCA-CLIENTE` | O servidor aceita um valor que deveria calcular ou derivar do token | Preço, taxa, `clienteId` ou usuário vindo do body ou de header livre (`X-Usuario`) |
| `NEG-SEGREGACAO` | Quem cria também aprova; não há quatro olhos | Aprovação sem checar aprovador ≠ solicitante |
| `NEG-CICLO-CONTA` | Conta bloqueada, encerrada ou falecida continua operando; sessão sobrevive a troca de senha ou revogação | Só o login checa o bloqueio, as operações não |

### B. Fluxo e estado
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-ESTADO` | Transição inválida é aceita | Aprovar o cancelado, estornar o estornado, reabrir o finalizado |
| `NEG-PULO-ETAPA` | Etapa final chamável direto | `POST /confirmar` sem a simulação ou o OTP validados no servidor |
| `NEG-ORDEM` | Evento fora de ordem ou versão velha sobrescreve a nova | Consumidor sem `version` ou timestamp de comparação |
| `NEG-REVERSAO` | Cancelar ou estornar não desfaz tudo; saga sem compensação | Cancela o pedido e mantém o cashback ou o limite reservado |

### C. Repetição e concorrência
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-IDEMPOTENCIA` | Reenvio ou replay repete o efeito | `@SqsListener` sem chave de idempotência (a SQS entrega pelo menos uma vez) |
| `NEG-CONCORRENCIA` | Corrida: verifica e depois usa sem lock, versão ou constraint | Dois saques simultâneos com o mesmo saldo |
| `NEG-FREQUENCIA` | Sem limite de tentativas ou anti-automação | OTP de 6 dígitos sem limite; enumeração de CPF |

### D. Entrada e valores
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-LIMITE-VALOR` | Sem teto por operação, dia, cliente ou relação com a origem | Devolução maior que a compra |
| `NEG-VALOR-INVALIDO` | Aceita negativo, zero, escala errada, overflow; arredondamento explorável | `double` em dinheiro; `-100` vira crédito |
| `NEG-LIMITE-QUANTIDADE` | Lista, lote, página ou upload sem teto | `size=1000000` derruba o serviço ou vaza a base |
| `NEG-FORMATO` | Documento, data ou chave sem validação; Unicode ou homóglifo | Chave com espaço invisível duplica o cadastro |

### E. Tempo
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-TEMPO` | Janela, prazo ou expiração ausente ou com a referência errada | Oferta expirada aceita; relógio do cliente decide; corte em UTC × BRT |

### F. Falhas e integrações
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-FALHA-ABERTA` | Erro, timeout ou dependência fora → a operação **segue** | `catch (Exception e) { return true; }` no antifraude |
| `NEG-FALHA-PARCIAL` | Efeito em A sem efeito em B, sem outbox nem compensação | Grava no banco e o publish no SNS falha em silêncio |
| `NEG-MENSAGEM-CONFIANCA` | O consumidor confia no payload sem validar a origem, o schema ou o dono | Mensagem define `clienteId` e valor; a fila aceita qualquer remetente |
| `NEG-MENSAGEM-VENENO` | Mensagem inválida trava a fila ou repete o efeito sem fim | Sem DLQ, sem `maxReceiveCount`, efeito antes do erro |
| `NEG-PRESUNCAO` | Regra assumida "no outro sistema" que ele não faz | O app confia que o gateway valida o limite, e o gateway não valida |

### G. Dados e privacidade
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-EXPOSICAO-DADO` | Resposta, log, evento ou URL com mais dados que o necessário | Entidade JPA serializada inteira; CPF em query string |
| `NEG-ENUMERACAO` | Erro ou tempo de resposta diferente revela se algo existe; ids sequenciais | "CPF já cadastrado" num endpoint público |
| `NEG-FINALIDADE` | Dado usado ou guardado sem consentimento, finalidade ou prazo (LGPD) | Consentimento revogado e o dado continua sendo compartilhado |

### H. Operação e governança
| Regra | Lacuna | Exemplo |
|---|---|---|
| `NEG-AUDITORIA` | Ação sensível sem trilha de quem, quando, o quê e de onde | Ajuste manual sem log |
| `NEG-CONFIG-INSEGURA` | Flag ou default que desliga a regra; `0` ou vazio significa "ilimitado" | `validacao.ativa=false` aceita em produção |
| `NEG-CAMINHO-PARALELO` | Batch, reprocessamento, endpoint de suporte ou migração sem as mesmas regras do fluxo online | Job de reprocessamento credita sem checar o estado |
| `NEG-INCENTIVO` | Benefício acumulável, auto-indicação, ciclo cancelar-e-recomprar | Cupom aplicado duas vezes em requisições paralelas |

Achado que não cabe no catálogo: use `NEG-OUTRO-<NOME-CURTO>`.

## Onde procurar no código

| Sinal | Onde |
|---|---|
| Entradas | `@RestController`, `@*Mapping`, `@SqsListener`, `@KafkaListener`, `@JmsListener`, `@Scheduled`, handlers Lambda, Step Functions |
| Estado | Enums `Status`/`Situacao`, `switch` sobre status, colunas `status` e `situacao`, `setStatus(` |
| Ator | `@PreAuthorize`, `SecurityContextHolder`, `@AuthenticationPrincipal`, `@RequestHeader`, campos `usuario`/`clienteId` no DTO |
| Concorrência | `@Version`, `@Lock`, `SELECT ... FOR UPDATE`, `ConditionExpression` (DynamoDB), `synchronized`, unique constraints |
| Idempotência | `idempotency`, `messageId`, `requestId`, `deduplication`, tabela de processados |
| Falha | `catch (Exception`, `@Retryable`, `@Recover`, `@CircuitBreaker` + `fallbackMethod`, `orElse(true)` |
| Regras | `@Valid`, `@Max`, `@DecimalMax`, `@Positive`, propriedades `limite`, `max`, `teto`, `prazo`, `janela`, `ativo` |
