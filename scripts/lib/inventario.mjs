// Etapa 3 (parte determinística): inventário factual de cada repo + detecção de mudanças.
// O LLM só reanalisa repos cujo SHA mudou desde a última análise (economia de tokens).
import fs from 'node:fs';
import path from 'node:path';
import {
  carregarConfig, executar, listarReposLocais, percorrerArquivos, gravarJson, lerJson,
  pastaSaida, garantirDir, hojeISO, hojeData, log,
} from './comum.mjs';

const PADROES = {
  sqs: [/@SqsListener\s*\(\s*(?:value\s*=\s*)?\{?\s*"([^"]+)"/g, /queue(?:Name|Url)?\s*[:=]\s*["']([\w\-.:/${}]+)["']/gi, /resource\s+"aws_sqs_queue"\s+"([\w-]+)"/g],
  sns: [/resource\s+"aws_sns_topic"\s+"([\w-]+)"/g, /topic(?:Arn|Name)\s*[:=]\s*["']([\w\-.:/${}]+)["']/gi],
  kafka: [/@KafkaListener\s*\([^)]*topics\s*=\s*\{?\s*"([^"]+)"/g, /\.send\(\s*"([\w.\-]+)"/g, /resource\s+"aws_msk_cluster"\s+"([\w-]+)"/g],
  s3: [/resource\s+"aws_s3_bucket"\s+"([\w-]+)"/g, /bucket(?:Name)?\s*[:=]\s*["']([\w\-.${}]+)["']/gi],
  dynamodb: [/resource\s+"aws_dynamodb_table"\s+"([\w-]+)"/g, /@DynamoDbBean|@DynamoDBTable\s*\(\s*tableName\s*=\s*"([^"]+)"/g],
  http: [/@FeignClient\s*\([^)]*(?:name|value)\s*=\s*"([^"]+)"/g, /https?:\/\/[\w.\-]+(?::\d+)?\/[\w\-/{}]*/g],
  bancos: [/jdbc:(\w+):/g],
};

const EXT_CODIGO = /\.(java|kt|ya?ml|properties|tf|tfvars|json|xml|gradle)$/i;

function extrair(conteudo, regexes) {
  const achados = new Set();
  for (const re of regexes) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(conteudo))) achados.add((m[1] || m[0]).slice(0, 120));
  }
  return achados;
}

function fatosDoRepo(repo) {
  const fatos = { build: [], java: null, spring: false, integracoes: {}, terraform: { arquivos: 0, recursos: {} }, endpoints: 0, arquivos: 0 };
  for (const k of Object.keys(PADROES)) fatos.integracoes[k] = new Set();

  for (const arq of percorrerArquivos(repo.caminho, p => EXT_CODIGO.test(p))) {
    fatos.arquivos++;
    const base = path.basename(arq);
    if (['pom.xml', 'build.gradle', 'build.gradle.kts'].includes(base)) fatos.build.push(base);
    let c;
    try { c = fs.readFileSync(arq, 'utf8'); } catch { continue; }
    if (c.length > 2_000_000) continue;
    if (base === 'pom.xml') {
      fatos.java ??= (/<(?:java\.version|maven\.compiler\.release)>([\d.]+)</.exec(c) || [])[1] || null;
      fatos.spring ||= c.includes('spring-boot');
    }
    if (/build\.gradle/.test(base)) {
      fatos.java ??= (/(?:sourceCompatibility|languageVersion\.set\(JavaLanguageVersion\.of)\s*[=(]?\s*['"]?(?:JavaVersion\.VERSION_)?([\d_.]+)/.exec(c) || [])[1] || null;
      fatos.spring ||= c.includes('org.springframework.boot');
    }
    if (arq.endsWith('.java') || arq.endsWith('.kt')) {
      fatos.endpoints += (c.match(/@(Get|Post|Put|Delete|Patch|Request)Mapping/g) || []).length;
    }
    if (arq.endsWith('.tf')) {
      fatos.terraform.arquivos++;
      for (const m of c.matchAll(/resource\s+"(aws_[\w]+)"\s+"([\w-]+)"/g)) {
        fatos.terraform.recursos[m[1]] = (fatos.terraform.recursos[m[1]] || 0) + 1;
      }
    }
    for (const [k, res] of Object.entries(PADROES)) for (const v of extrair(c, res)) fatos.integracoes[k].add(v);
  }
  for (const k of Object.keys(fatos.integracoes)) {
    fatos.integracoes[k] = [...fatos.integracoes[k]].sort().slice(0, 50);
    if (!fatos.integracoes[k].length) delete fatos.integracoes[k];
  }
  fatos.build = [...new Set(fatos.build)].sort();
  return fatos;
}

export function inventario() {
  const cfg = carregarConfig();
  garantirDir(cfg.caminhos.memoriaRepos);
  const repos = listarReposLocais(cfg);
  const itens = [];
  const pendentes = [];
  const eventosTimeline = [];

  for (const repo of repos) {
    const sha = executar('git', ['-C', repo.caminho, 'rev-parse', 'HEAD']).saida;
    const ultimo = executar('git', ['-C', repo.caminho, 'log', '-1', '--format=%cI|%an|%s']).saida.split('|');
    const memArq = path.join(cfg.caminhos.memoriaRepos, `${repo.nome}.json`);
    const mem = lerJson(memArq, null);
    const shaAnalisado = mem?.shaAnalisado || null;

    let mudancas = [];
    if (shaAnalisado && shaAnalisado !== sha) {
      const lg = executar('git', ['-C', repo.caminho, 'log', '--no-merges', '--format=%h|%cs|%an|%s', `${shaAnalisado}..${sha}`]);
      mudancas = lg.ok ? lg.saida.split('\n').filter(Boolean).slice(0, 30) : ['(histórico reescrito; reanalisar completo)'];
    }
    const precisaAnalise = !shaAnalisado || shaAnalisado !== sha;
    if (precisaAnalise) {
      pendentes.push({ nome: repo.nome, sigla: repo.sigla, tipo: repo.tipo, caminho: repo.caminho, motivo: shaAnalisado ? 'mudou' : 'novo', mudancas });
      eventosTimeline.push(shaAnalisado
        ? `- ${hojeData()} · **${repo.sigla}/${repo.nome}** · ${shaAnalisado.slice(0, 7)}→${sha.slice(0, 7)}\n` + mudancas.map(m => `  - ${m}`).join('\n')
        : `- ${hojeData()} · **${repo.sigla}/${repo.nome}** · primeira análise em ${sha.slice(0, 7)}`);
    }

    itens.push({
      nome: repo.nome, sigla: repo.sigla, tipo: repo.tipo,
      sha, ultimoCommit: { data: ultimo[0], autor: ultimo[1], mensagem: ultimo[2] },
      shaAnalisado, precisaAnalise,
      resumo: mem?.resumo || null,
      fatos: fatosDoRepo(repo),
    });
  }

  const pasta = pastaSaida(cfg, 3);
  const inv = { geradoEm: hojeISO(), total: itens.length, pendentesAnalise: pendentes.length, repos: itens };
  gravarJson(path.join(pasta, 'inventario.json'), inv);
  gravarJson(path.join(cfg.caminhos.memoria, 'pendentes.json'), { geradoEm: inv.geradoEm, pendentes });

  // Inventário em Markdown: uma tabela por sigla, sem prosa.
  const porSigla = {};
  for (const r of itens) (porSigla[r.sigla] ||= []).push(r);
  const md = [`# Inventário da plataforma — ${hojeData()}`, '', `Repos: ${itens.length} · Siglas: ${Object.keys(porSigla).length} · Pendentes de análise: ${pendentes.length}`, ''];
  for (const [sigla, rs] of Object.entries(porSigla)) {
    md.push(`## ${sigla.toUpperCase()}`, '', '| Tipo | Repo | Java | Endpoints | Integrações | Terraform (recursos) | Último commit |', '|---|---|---|---|---|---|---|');
    for (const r of rs) {
      const integ = Object.entries(r.fatos.integracoes).filter(([k]) => k !== 'http').map(([k, v]) => `${k}:${v.length}`).join(' ') || '-';
      const tf = Object.values(r.fatos.terraform.recursos).reduce((a, b) => a + b, 0) || '-';
      md.push(`| ${r.tipo} | ${r.nome} | ${r.fatos.java || '-'} | ${r.fatos.endpoints} | ${integ} | ${tf} | ${(r.ultimoCommit.data || '').slice(0, 10)} |`);
    }
    md.push('');
  }
  fs.writeFileSync(path.join(pasta, 'inventario.md'), md.join('\n'), 'utf8');

  if (eventosTimeline.length) {
    const cab = fs.existsSync(cfg.caminhos.timeline) ? '' : '# Linha do tempo da plataforma\n\nAppend-only. Uma entrada por mudança detectada.\n\n';
    fs.appendFileSync(cfg.caminhos.timeline, cab + eventosTimeline.join('\n') + '\n', 'utf8');
  }
  console.log(JSON.stringify({ total: itens.length, pendentes: pendentes.map(p => `${p.sigla}/${p.nome} (${p.motivo})`) }, null, 2));
  log(`inventário: ${path.join(pasta, 'inventario.json')}`);
  return inv;
}

// Chamado pelo agente DEPOIS de analisar um repo: grava o resumo e o SHA na memória.
export function memorizar(nome, arquivoResumo) {
  const cfg = carregarConfig();
  const repo = listarReposLocais(cfg).find(r => r.nome === nome);
  if (!repo) throw new Error(`repo não encontrado localmente: ${nome}`);
  const resumo = JSON.parse(fs.readFileSync(arquivoResumo, 'utf8'));
  const obrig = ['proposito', 'integracoes', 'regrasNegocio', 'riscos'];
  const faltando = obrig.filter(k => !(k in resumo));
  if (faltando.length) throw new Error(`resumo sem campos obrigatórios: ${faltando.join(', ')}`);
  const sha = executar('git', ['-C', repo.caminho, 'rev-parse', 'HEAD']).saida;
  gravarJson(path.join(cfg.caminhos.memoriaRepos, `${nome}.json`), { nome, sigla: repo.sigla, tipo: repo.tipo, shaAnalisado: sha, analisadoEm: hojeISO(), resumo });
  console.log(`memória gravada: ${nome} @ ${sha.slice(0, 7)}`);
}
