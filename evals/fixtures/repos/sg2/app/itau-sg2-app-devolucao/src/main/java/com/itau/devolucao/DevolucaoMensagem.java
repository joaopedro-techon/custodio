package com.itau.devolucao;

import java.math.BigDecimal;

public record DevolucaoMensagem(String clienteId, BigDecimal valor) { }
