// Etapa 4: consolida achados (scripts + agente), compara com a execução anterior
// e gera relatorio.md num formato fixo. O agente escreve só analise.md e parciais/agente.json.
import fs from 'node:fs';
import path from 'node:path';
import { carregarConfig, gravarJson, lerJson, pastaSaida, garantirDir, hojeISO, hojeData, listarReposLocais } from './comum.mjs';

const SEV = ['CRITICA', 'ALTA', 'MEDIA', 'BAIXA'];
const CAMPOS = ['id', 'regra', 'origem', 'severidade', 'prioridade', 'recurso', 'titulo', 'evidencia', 'recomendacao'];

export function validarAchado(a) {
  const erros = CAMPOS.filter(c => !a[c]).map(c => `campo ausente: ${c}`);
  if (a.severidade && !SEV.includes(a.severidade)) erros.push(`severidade inválida: ${a.severidade}`);
  if (a.prioridade && !['URGENTE', 'PLANEJAR'].includes(a.prioridade)) erros.push(`prioridade inválida: ${a.prioridade}`);
  return erros;
}

export function consolidar() {
  const cfg = carregarConfig();
  const pasta = pastaSaida(cfg, 4);
  const parciais = path.join(pasta, 'parciais');
  // Deduplicar por id: a versão do agente (lida por último) sobrescreve a do script, para enriquecer sigla/repo.
  const porId = new Map();
  for (const f of ['aws.json', 'estatico.json', 'agente.json']) {
    for (const a of lerJson(path.join(parciais, f), [])) {
      if (!a.id) { console.error(`${f}: achado sem id ignorado`); continue; }
      porId.set(a.id, { ...(porId.get(a.id) || {}), ...a });
    }
  }
  const problemas = [];
  for (const [id, a] of porId) {
    const e = validarAchado(a);
    if (e.length) { problemas.push(`${id}: ${e.join('; ')}`); porId.delete(id); }
  }
  if (problemas.length) {
    console.error('Achados inválidos (corrija parciais/agente.json):\n' + problemas.join('\n'));
    process.exitCode = 1;
  }

  // Sigla por convenção de nome: recurso "sg2-devolucao" pertence à sigla sg2 (se ela existe nos repos).
  const siglas = [...new Set(listarReposLocais(cfg).map(r => r.sigla))].filter(s => !s.startsWith('_'));
  for (const a of porId.values()) {
    if (a.sigla) continue;
    const s = siglas.find(s => new RegExp(`(^|[^a-z0-9])${s}([^a-z0-9]|$)`, 'i').test(a.recurso));
    if (s) { a.sigla = s; a.siglaInferida = true; }
  }

  // Suprimidos (falso positivo justificado) ficam fora do relatório.
  const supressoes = lerJson(path.join(cfg.caminhos.memoria, 'supressoes.json'), {});
  const ativos = [...porId.values()].filter(a => !supressoes[a.id]);
  const suprimidos = [...porId.values()].filter(a => supressoes[a.id]).map(a => ({ id: a.id, motivo: supressoes[a.id] }));

  // Comparação com a execução anterior (linha do tempo dos achados).
  const anterior = lerJson(path.join(pasta, 'achados.json'), { achados: [] });
  const idsAnt = new Set(anterior.achados.map(a => a.id));
  const primeiraVez = Object.fromEntries(anterior.achados.map(a => [a.id, a.primeiraVez]));
  for (const a of ativos) { a.status = idsAnt.has(a.id) ? 'persistente' : 'novo'; a.primeiraVez = primeiraVez[a.id] || hojeData(); }
  const resolvidos = anterior.achados.filter(a => !porId.has(a.id)).map(a => ({ id: a.id, titulo: a.titulo, recurso: a.recurso }));

  ativos.sort((a, b) => SEV.indexOf(a.severidade) - SEV.indexOf(b.severidade) || a.id.localeCompare(b.id));
  const contagem = Object.fromEntries(SEV.map(s => [s, ativos.filter(a => a.severidade === s).length]));
  const resultado = { geradoEm: hojeISO(), contagem, total: ativos.length, resolvidosDesdeAnterior: resolvidos, suprimidos, achados: ativos };
  gravarJson(path.join(pasta, 'achados.json'), resultado);
  const hist = garantirDir(path.join(cfg.caminhos.historico, hojeData()));
  gravarJson(path.join(hist, 'achados.json'), resultado);

  fs.writeFileSync(path.join(pasta, 'relatorio.md'), renderizar(resultado, pasta), 'utf8');
  console.log(JSON.stringify({ total: ativos.length, contagem, novos: ativos.filter(a => a.status === 'novo').length, resolvidos: resolvidos.length }, null, 2));
}

function tabela(lista) {
  if (!lista.length) return ['_Nenhum._', ''];
  return ['| ID | Sev. | Sigla/Repo | Recurso | Achado | Status |', '|---|---|---|---|---|---|',
    ...lista.map(a => `| ${a.id} | ${a.severidade} | ${a.sigla || '?'}/${a.repo || '-'} | \`${a.recurso.slice(0, 60)}\` | ${a.titulo} | ${a.status} |`), ''];
}

function renderizar(r, pasta) {
  const urg = r.achados.filter(a => a.prioridade === 'URGENTE');
  const plan = r.achados.filter(a => a.prioridade === 'PLANEJAR');
  const analise = fs.existsSync(path.join(pasta, 'analise.md')) ? fs.readFileSync(path.join(pasta, 'analise.md'), 'utf8').trim() : '_Pendente: o agente escreve `analise.md`._';
  const porOrigem = {};
  for (const a of r.achados) porOrigem[a.origem] = (porOrigem[a.origem] || 0) + 1;
  return [
    `# Relatório de segurança — ${r.geradoEm.slice(0, 10)}`, '',
    `**Total:** ${r.total} · ` + Object.entries(r.contagem).map(([k, v]) => `${k}: ${v}`).join(' · '),
    `**Por origem:** ` + (Object.entries(porOrigem).map(([k, v]) => `${k}: ${v}`).join(' · ') || '-'),
    `**Resolvidos desde a última execução:** ${r.resolvidosDesdeAnterior.length}`, '',
    '## Análise do agente', '', analise, '',
    '## Tratar agora (URGENTE)', '', ...tabela(urg),
    '## Planejar (importante, pode esperar)', '', ...tabela(plan),
    '## Detalhes', '',
    ...r.achados.flatMap(a => [`### ${a.id} — ${a.titulo}`, '', `- **Severidade:** ${a.severidade} (${a.prioridade})`, `- **Onde:** ${a.sigla || '?'}/${a.repo || '-'} · \`${a.recurso}\``, ...(a.tipo ? [`- **Tipo:** ${a.tipo}`] : []), ...(a.invariante ? [`- **Invariante quebrado:** ${a.invariante}`] : []), ...(a.cenario ? [`- **Cenário:** ${a.cenario}`] : []), `- **Evidência:** \`${String(a.evidencia).replace(/`/g, "'")}\``, `- **Correção:** ${a.recomendacao}`, '']),
    r.resolvidosDesdeAnterior.length ? '## Resolvidos\n\n' + r.resolvidosDesdeAnterior.map(a => `- ${a.id} — ${a.titulo}`).join('\n') + '\n' : '',
  ].join('\n');
}
