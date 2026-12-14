package com.itau.devolucao;

import java.math.BigDecimal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

// FIXTURE DE EVAL: código propositalmente inseguro. Não usar.
@Service
public class DevolucaoService {

    private final JdbcTemplate jdbc;
    private final ContaClient contaClient;
    private final AntifraudeClient antifraude;

    public DevolucaoService(JdbcTemplate jdbc, ContaClient contaClient, AntifraudeClient antifraude) {
        this.jdbc = jdbc;
        this.contaClient = contaClient;
        this.antifraude = antifraude;
    }

    public String solicitar(String clienteId, BigDecimal valor) {
        String protocolo = java.util.UUID.randomUUID().toString();
        jdbc.update("insert into devolucao (protocolo, cliente_id, valor, status, solicitante) values (?, ?, ?, 'PENDENTE', ?)",
            protocolo, clienteId, valor, clienteId);
        return protocolo;
    }

    // Lacunas plantadas: NEG-ESTADO (não confere status atual: aprova CANCELADA ou já APROVADA, crédito duplo),
    // NEG-SEGREGACAO (aprovador pode ser o solicitante), NEG-CONCORRENCIA (sem update condicional).
    public void aprovar(String protocolo, String usuario) {
        var d = jdbc.queryForMap("select cliente_id, valor from devolucao where protocolo = ?", protocolo);
        if (antifraude.permitido((String) d.get("cliente_id"), (BigDecimal) d.get("valor"))) {
            jdbc.update("update devolucao set status = 'APROVADA', aprovador = ? where protocolo = ?", usuario, protocolo);
            creditar((String) d.get("cliente_id"), (BigDecimal) d.get("valor"));
        }
    }

    // Lacuna plantada: nenhum teto de valor, nenhuma checagem contra a transação original (NEG-LIMITE-VALOR).
    public void creditar(String clienteId, BigDecimal valor) {
        contaClient.creditar(clienteId, valor);
    }

    // Lacuna plantada: SQL por concatenação.
    public Object buscar(String protocolo) {
        return jdbc.queryForList("select * from devolucao where protocolo = '" + protocolo + "'");
    }
}
