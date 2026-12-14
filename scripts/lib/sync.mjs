// Etapas 1 e 2: descobrir repositórios por prefixo, clonar em pastas sigla/tipo,
// mudar para a develop e fazer pull. Repositório existente: só fetch + switch + pull.
import fs from 'node:fs';
import path from 'node:path';
import {
  carregarConfig, executar, executarAsync, emPool, caminhoRepo, classificarRepo,
  gravarJson, lerJson, pastaSaida, garantirDir, hojeISO, log,
} from './comum.mjs';

export function interpretarFonte(fonte) {
  // Aceita "https://github.com/owner/prefixo*", "github.com/owner/prefixo*" ou "owner/prefixo*".
  const limpo = fonte.replace(/^https?:\/\//, '').replace(/^github\.com\//, '').replace(/\/$/, '');
  const [owner, padrao = '*'] = limpo.split('/');
  if (!owner) throw new Error(`fonte inválida: ${fonte}`);
  const prefixo = padrao.replace(/\*+$/, '');
  return { owner, prefixo, exato: !padrao.endsWith('*') };
}

export function descobrirRepos(cfg) {
  const encontrados = new Map();
  for (const fonte of cfg.github.fontes) {
    const { owner, prefixo, exato } = interpretarFonte(fonte);
    const r = executar('gh', ['repo', 'list', owner, '--limit', String(cfg.github.limitePorOwner),
      '--json', 'name,nameWithOwner,isArchived,url']);
    if (!r.ok) throw new Error(`gh repo list ${owner} falhou: ${r.erro}`);
    for (const repo of JSON.parse(r.saida || '[]')) {
      if (repo.isArchived && !cfg.github.incluirArquivados) continue;
      const nome = repo.name.toLowerCase();
      const alvo = prefixo.toLowerCase();
      if (exato ? nome === alvo : nome.startsWith(alvo)) encontrados.set(repo.nameWithOwner, repo);
    }
  }
  return [...encontrados.values()].sort((a, b) => a.nameWithOwner.localeCompare(b.nameWithOwner));
}

async function git(dir, ...args) { return executarAsync('git', ['-C', dir, ...args]); }

async function sincronizarUm(cfg, repo) {
  const destino = caminhoRepo(cfg, repo.name);
  const cls = classificarRepo(cfg, repo.name);
  const res = { repo: repo.nameWithOwner, nome: repo.name, ...cls, caminho: path.relative(cfg.caminhos.workspace, destino).replace(/\\/g, '/'), acao: '', status: '', shaAntes: null, shaDepois: null, detalhe: '' };
  const branch = cfg.branchAlvo;

  if (!fs.existsSync(path.join(destino, '.git'))) {
    garantirDir(path.dirname(destino));
    const c = await executarAsync('gh', ['repo', 'clone', repo.nameWithOwner, destino, '--', '--quiet']);
    if (!c.ok) return { ...res, acao: 'clone', status: 'erro', detalhe: c.erro.slice(0, 300) };
    res.acao = 'clone';
  } else {
    res.acao = 'pull';
    res.shaAntes = (await git(destino, 'rev-parse', 'HEAD')).saida || null;
  }

  const sujo = await git(destino, 'status', '--porcelain');
  if (sujo.saida) return { ...res, status: 'ignorado-alteracoes-locais', detalhe: 'working tree com alterações; resolva antes de sincronizar' };

  const f = await git(destino, 'fetch', 'origin', '--prune', '--quiet');
  if (!f.ok) return { ...res, status: 'erro', detalhe: `fetch: ${f.erro.slice(0, 300)}` };

  const remota = await git(destino, 'ls-remote', '--heads', 'origin', branch);
  if (!remota.saida) return { ...res, status: 'sem-develop', detalhe: `branch ${branch} não existe no remoto` };

  const local = await git(destino, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
  const sw = local.ok
    ? await git(destino, 'switch', branch, '--quiet')
    : await git(destino, 'switch', '-c', branch, '--track', `origin/${branch}`, '--quiet');
  if (!sw.ok) return { ...res, status: 'erro', detalhe: `switch: ${sw.erro.slice(0, 300)}` };

  const p = await git(destino, 'pull', '--ff-only', '--quiet', 'origin', branch);
  if (!p.ok) return { ...res, status: 'erro', detalhe: `pull --ff-only: ${p.erro.slice(0, 300)}` };

  res.shaDepois = (await git(destino, 'rev-parse', 'HEAD')).saida;
  res.status = res.acao === 'clone' ? 'clonado' : (res.shaAntes === res.shaDepois ? 'sem-mudancas' : 'atualizado');
  return res;
}

export async function sync() {
  const cfg = carregarConfig();
  const repos = descobrirRepos(cfg);
  log(`${repos.length} repositório(s) encontrados para ${cfg.github.fontes.join(', ')}`);
  const resultados = await emPool(repos, cfg.github.paralelismo, async (r, i) => {
    const x = await sincronizarUm(cfg, r);
    log(`[${i + 1}/${repos.length}] ${x.nome}: ${x.status}`);
    return x;
  });

  const resumo = {};
  for (const r of resultados) resumo[r.status] = (resumo[r.status] || 0) + 1;
  const pasta = pastaSaida(cfg, 1);
  const relatorio = { geradoEm: hojeISO(), branch: cfg.branchAlvo, fontes: cfg.github.fontes, resumo, repos: resultados };
  gravarJson(path.join(pasta, 'sync.json'), relatorio);

  const linhas = [
    `# Sync — ${relatorio.geradoEm.slice(0, 10)}`, '',
    `Branch: \`${cfg.branchAlvo}\` · Total: ${resultados.length} · ` + Object.entries(resumo).map(([k, v]) => `${k}: ${v}`).join(' · '), '',
    '| Sigla | Tipo | Repo | Status | Detalhe |', '|---|---|---|---|---|',
    ...resultados.map(r => `| ${r.sigla} | ${r.tipo} | ${r.nome} | ${r.status} | ${r.detalhe || ''} |`),
  ];
  fs.writeFileSync(path.join(pasta, 'sync.md'), linhas.join('\n') + '\n', 'utf8');
  console.log(JSON.stringify({ total: resultados.length, resumo, relatorio: path.join(pasta, 'sync.json') }, null, 2));
  return relatorio;
}
