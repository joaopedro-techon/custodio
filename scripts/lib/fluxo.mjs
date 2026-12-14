// Máquina de estados do workflow: garante a ordem 1→8 e valida os artefatos de cada etapa.
// "Se a ordem é fixa, coloque no código" (padrão Prompt chaining).
import fs from 'node:fs';
import path from 'node:path';
import {
  carregarConfig, ETAPAS, executar, listarReposLocais, lerJson, gravarJson, pastaSaida,
  hojeISO, slug, log,
} from './comum.mjs';

function estado(cfg) { return lerJson(cfg.caminhos.estado, { execucao: null, etapas: {} }); }
function salvar(cfg, e) { gravarJson(cfg.caminhos.estado, e); }

export function iniciar() {
  const cfg = carregarConfig();
  const e = { execucao: hojeISO(), etapas: {} };
  salvar(cfg, e);
  console.log(`nova execução: ${e.execucao}. Próxima etapa: 1 (node scripts/custodio.mjs sync)`);
}

export function mostrarEstado() {
  const cfg = carregarConfig();
  const e = estado(cfg);
  const prox = proximaEtapa(e);
  console.log(JSON.stringify({ ...e, proximaEtapa: prox ? `${prox} (${ETAPAS[prox].nome})` : 'fim' }, null, 2));
}

function proximaEtapa(e) {
  for (let n = 1; n <= 8; n++) if (e.etapas[n]?.status !== 'concluida') return n;
  return null;
}

// Bloqueia começar a etapa N se alguma anterior não foi concluída nesta execução.
export function gate(n) {
  const cfg = carregarConfig();
  const e = estado(cfg);
  if (!e.execucao) throw new Error('nenhuma execução ativa: rode "node scripts/custodio.mjs iniciar"');
  const prox = proximaEtapa(e);
  if (prox !== null && n > prox) {
    console.error(`BLOQUEADO: etapa ${n} exige concluir antes a etapa ${prox} (${ETAPAS[prox].nome}).`);
    process.exit(2);
  }
  e.etapas[n] = { ...(e.etapas[n] || {}), status: 'em-andamento', inicio: hojeISO() };
  salvar(cfg, e);
  console.log(`OK: etapa ${n} (${ETAPAS[n].nome}) liberada. Saída em ${path.join(cfg.caminhos.saida, ETAPAS[n].pasta)}`);
}

const existe = (p) => fs.existsSync(p) && fs.statSync(p).size > 0;

function backlog(cfg) { return lerJson(path.join(pastaSaida(cfg, 5), 'backlog.json'), null); }

const VALIDADORES = {
  1: cfg => { const s = lerJson(path.join(pastaSaida(cfg, 1), 'sync.json')); return s ? [] : ['sync.json ausente: rode "custodio sync"']; },
  2: cfg => {
    const s = lerJson(path.join(pastaSaida(cfg, 1), 'sync.json'), { repos: [] });
    return s.repos.filter(r => r.status === 'erro').map(r => `repo com erro no sync: ${r.nome} — ${r.detalhe}`);
  },
  3: cfg => {
    const p = pastaSaida(cfg, 3);
    const erros = ['inventario.json', 'inventario.md', 'plataforma.drawio', 'jornada.drawio', 'regras-negocio.md']
      .filter(f => !existe(path.join(p, f))).map(f => `faltando 03-plataforma/${f}`);
    for (const r of listarReposLocais(cfg)) {
      const mem = lerJson(path.join(cfg.caminhos.memoriaRepos, `${r.nome}.json`));
      const sha = executar('git', ['-C', r.caminho, 'rev-parse', 'HEAD']).saida;
      if (!mem || mem.shaAnalisado !== sha) erros.push(`repo sem análise na memória para o SHA atual: ${r.sigla}/${r.nome}`);
    }
    return erros;
  },
  4: cfg => {
    const p = pastaSaida(cfg, 4);
    const erros = ['achados.json', 'relatorio.md', 'analise.md', 'invariantes.md'].filter(f => !existe(path.join(p, f))).map(f => `faltando 04-seguranca/${f}`);
    // Achados de negócio precisam do cenário reproduzível e do invariante quebrado.
    for (const a of lerJson(path.join(p, 'achados.json'), { achados: [] }).achados || [])
      if (a.origem === 'neg') for (const c of ['tipo', 'invariante', 'cenario']) if (!a[c]) erros.push(`${a.id}: achado NEG sem "${c}"`);
    return erros;
  },
  5: cfg => {
    const b = backlog(cfg);
    if (!b) return ['faltando 05-refinamento/backlog.json'];
    const erros = [];
    const ids = new Set(lerJson(path.join(pastaSaida(cfg, 4), 'achados.json'), { achados: [] }).achados.map(a => a.id));
    for (const t of b.tarefas || []) {
      for (const c of ['id', 'sigla', 'repo', 'titulo', 'achados', 'passos', 'criteriosAceite', 'testes', 'autogrill'])
        if (!t[c] || (Array.isArray(t[c]) && !t[c].length)) erros.push(`${t.id || '?'}: campo ausente ${c}`);
      for (const a of t.achados || []) if (!ids.has(a)) erros.push(`${t.id}: achado inexistente ${a}`);
    }
    if (!erros.length) renderizarBacklog(cfg, b);
    return erros;
  },
  6: cfg => {
    const b = backlog(cfg) || { tarefas: [] };
    const p = pastaSaida(cfg, 6);
    return b.tarefas.flatMap(t => {
      if (!['implementada', 'bloqueada', 'adiada'].includes(t.status)) return [`${t.id}: status deve ser implementada|bloqueada|adiada (atual: ${t.status || 'vazio'})`];
      if (t.status === 'implementada' && !existe(path.join(p, `${t.id}.md`))) return [`${t.id}: faltando 06-implementacao/${t.id}.md`];
      return [];
    });
  },
  7: cfg => {
    const b = backlog(cfg) || { tarefas: [] };
    const p = pastaSaida(cfg, 7);
    return b.tarefas.filter(t => t.status === 'implementada').flatMap(t => {
      const f = path.join(p, `${t.id}.md`);
      if (!existe(f)) return [`${t.id}: faltando 07-testes/${t.id}.md`];
      return /^Resultado:\s*(PASSOU|NAO-APLICAVEL)/m.test(fs.readFileSync(f, 'utf8')) ? [] : [`${t.id}: 07-testes/${t.id}.md sem linha "Resultado: PASSOU" (ou NAO-APLICAVEL justificado)`];
    });
  },
  8: cfg => {
    const b = backlog(cfg) || { tarefas: [] };
    const c = lerJson(path.join(pastaSaida(cfg, 8), 'commits.json'), { commits: [] });
    const feitos = new Set(c.commits.map(x => x.tarefa));
    return b.tarefas.filter(t => t.status === 'implementada' && !feitos.has(t.id)).map(t => `${t.id}: sem commit (rode "custodio commit ${t.id}")`);
  },
};

export function concluir(n) {
  const cfg = carregarConfig();
  const e = estado(cfg);
  if (!['em-andamento', 'concluida'].includes(e.etapas[n]?.status)) {
    console.error(`Etapa ${n} não foi liberada. Rode antes: node scripts/custodio.mjs gate ${n}`);
    process.exit(2);
  }
  const erros = VALIDADORES[n](cfg);
  if (erros.length) {
    console.error(`Etapa ${n} NÃO pode ser concluída:\n- ` + erros.join('\n- '));
    process.exit(2);
  }
  e.etapas[n] = { ...(e.etapas[n] || {}), status: 'concluida', fim: hojeISO() };
  salvar(cfg, e);
  const prox = proximaEtapa(e);
  console.log(`etapa ${n} concluída. Próxima: ${prox ? `${prox} (${ETAPAS[prox].nome})` : 'fim do workflow'}`);
}

function renderizarBacklog(cfg, b) {
  const p = pastaSaida(cfg, 5);
  const porSigla = {};
  for (const t of b.tarefas) (porSigla[t.sigla] ||= []).push(t);
  for (const [sigla, ts] of Object.entries(porSigla)) {
    const md = [`# Backlog de segurança — ${sigla.toUpperCase()}`, '', '| Tarefa | Repo | Achados | Título | Branch |', '|---|---|---|---|---|',
      ...ts.map(t => `| ${t.id} | ${t.repo} | ${t.achados.join(', ')} | ${t.titulo} | \`${nomeBranch(cfg, t)}\` |`), '',
      ...ts.flatMap(t => [`## ${t.id} — ${t.titulo}`, '', `**Repo:** ${t.repo}`, '', '**Passos**', ...t.passos.map((x, i) => `${i + 1}. ${x}`), '', '**Critérios de aceite**', ...t.criteriosAceite.map(x => `- [ ] ${x}`), '', '**Testes**', ...t.testes.map(x => `- ${x}`), ''])];
    fs.writeFileSync(path.join(p, `${sigla}.md`), md.join('\n'), 'utf8');
  }
}

export function nomeBranch(cfg, t) {
  const sigla = slug(t.sigla, 10);
  const id = slug(t.id, 20);
  const meio = id.startsWith(`${sigla}-`) ? id : `${sigla}-${id}`; // evita "sg2-sg2-001"
  return `${cfg.correcao.prefixoBranch}-${meio}-${slug(t.titulo, 35)}`;
}

function acharTarefa(cfg, id) {
  const b = backlog(cfg);
  const t = b?.tarefas?.find(x => x.id === id);
  if (!t) throw new Error(`tarefa ${id} não existe em 05-refinamento/backlog.json`);
  const repo = listarReposLocais(cfg).find(r => r.nome === t.repo);
  if (!repo) throw new Error(`repo ${t.repo} não está clonado`);
  return { t, repo };
}

// Etapa 6: cria (ou volta para) a branch da tarefa a partir da develop atualizada.
export function branch(id) {
  const cfg = carregarConfig();
  const { t, repo } = acharTarefa(cfg, id);
  const nome = nomeBranch(cfg, t);
  const g = (...a) => executar('git', ['-C', repo.caminho, ...a]);
  if (g('status', '--porcelain').saida) throw new Error(`${repo.nome} tem alterações não commitadas`);
  const existeLocal = g('rev-parse', '--verify', '--quiet', `refs/heads/${nome}`).ok;
  const r = existeLocal ? g('switch', nome) : g('switch', '-c', nome, cfg.branchAlvo);
  if (!r.ok) throw new Error(r.erro);
  console.log(JSON.stringify({ tarefa: id, repo: repo.caminho, branch: nome }, null, 2));
}

// Etapa 8: commit padronizado e registrado.
export function commit(id) {
  const cfg = carregarConfig();
  const { t, repo } = acharTarefa(cfg, id);
  const nome = nomeBranch(cfg, t);
  const g = (...a) => executar('git', ['-C', repo.caminho, ...a]);
  const atual = g('rev-parse', '--abbrev-ref', 'HEAD').saida;
  if (atual !== nome) throw new Error(`branch atual é "${atual}", esperado "${nome}". Rode "custodio branch ${id}".`);
  if (!existe(path.join(pastaSaida(cfg, 7), `${id}.md`))) throw new Error(`sem evidência de teste em 07-testes/${id}.md`);
  if (!g('status', '--porcelain').saida) throw new Error('nada para commitar');
  g('add', '-A');
  const msg = `fix(security): ${t.titulo}\n\nTarefa: ${t.id}\nAchados: ${t.achados.join(', ')}\nSigla: ${t.sigla}\nRelatório: 04-seguranca/relatorio.md\nGerado-por: custodio`;
  const c = g('commit', '-m', msg);
  if (!c.ok) throw new Error(`commit falhou: ${c.erro}`);
  const sha = g('rev-parse', 'HEAD').saida;
  let push = 'desativado (custodio.config.json → correcao.permitirPush)';
  if (cfg.correcao.permitirPush) push = g('push', '-u', 'origin', nome).ok ? 'ok' : 'falhou';
  const arq = path.join(pastaSaida(cfg, 8), 'commits.json');
  const reg = lerJson(arq, { commits: [] });
  reg.commits = reg.commits.filter(x => x.tarefa !== id).concat({ tarefa: id, repo: t.repo, sigla: t.sigla, branch: nome, sha, em: hojeISO(), push });
  gravarJson(arq, reg);
  log(`commit ${sha.slice(0, 7)} em ${repo.nome}@${nome} (push: ${push})`);
}
