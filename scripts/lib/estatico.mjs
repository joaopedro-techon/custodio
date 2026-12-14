// Etapa 4 (parte determinística): regras estáticas em Terraform e código Java.
// Regex simples e explicáveis. O agente valida cada achado antes de reportar.
import fs from 'node:fs';
import path from 'node:path';
import { carregarConfig, listarReposLocais, percorrerArquivos, gravarJson, pastaSaida } from './comum.mjs';
import { achado } from './aws.mjs';

function blocosTerraform(conteudo) {
  const blocos = [];
  const re = /resource\s+"([\w]+)"\s+"([\w-]+)"\s*\{/g;
  let m;
  while ((m = re.exec(conteudo))) {
    let nivel = 1, i = re.lastIndex;
    while (i < conteudo.length && nivel > 0) { if (conteudo[i] === '{') nivel++; else if (conteudo[i] === '}') nivel--; i++; }
    const linha = conteudo.slice(0, m.index).split('\n').length;
    blocos.push({ tipo: m[1], nome: m[2], corpo: conteudo.slice(m.index, i), linha });
  }
  return blocos;
}

const REGRAS_TF = [
  { regra: 'IAC-SG-ABERTO', sev: 'ALTA', tipos: /^aws_(security_group|security_group_rule|vpc_security_group_ingress_rule)$/,
    teste: b => (b.tipo === 'aws_security_group' ? /ingress\s*\{[^}]*(0\.0\.0\.0\/0|::\/0)/s.test(b.corpo)
      : b.tipo === 'aws_security_group_rule' ? /type\s*=\s*"ingress"/.test(b.corpo) && /(0\.0\.0\.0\/0|::\/0)/.test(b.corpo)
      : /cidr_ipv[46]\s*=\s*"(0\.0\.0\.0\/0|::\/0)"/.test(b.corpo)),
    titulo: 'Security group com ingress da internet', rec: 'Restringir origem a CIDR interno ou security group de origem.' },
  { regra: 'IAC-S3-ACL-PUBLICA', sev: 'CRITICA', tipos: /^aws_s3_bucket(_acl)?$/, teste: b => /acl\s*=\s*"public-read(-write)?"/.test(b.corpo),
    titulo: 'Bucket com ACL pública', rec: 'Remover ACL pública; usar bucket owner enforced.' },
  { regra: 'IAC-S3-BLOQUEIO-DESLIGADO', sev: 'ALTA', tipos: /^aws_s3_(bucket_)?public_access_block$|^aws_s3_account_public_access_block$/, teste: b => /(block_public_acls|block_public_policy|ignore_public_acls|restrict_public_buckets)\s*=\s*false/.test(b.corpo),
    titulo: 'Block Public Access desligado', rec: 'Manter as 4 flags em true.' },
  { regra: 'IAC-RDS-PUBLICO', sev: 'CRITICA', tipos: /^aws_(db_instance|rds_cluster_instance)$/, teste: b => /publicly_accessible\s*=\s*true/.test(b.corpo),
    titulo: 'Banco publicamente acessível', rec: 'publicly_accessible = false e subnet privada.' },
  { regra: 'IAC-RDS-SEM-CRIPTOGRAFIA', sev: 'ALTA', tipos: /^aws_(db_instance|rds_cluster)$/, teste: b => /storage_encrypted\s*=\s*false/.test(b.corpo),
    titulo: 'Banco sem criptografia em repouso', rec: 'storage_encrypted = true com kms_key_id.' },
  { regra: 'IAC-EC2-IMDSV1', sev: 'MEDIA', tipos: /^aws_(instance|launch_template)$/, teste: b => /http_tokens\s*=\s*"optional"/.test(b.corpo),
    titulo: 'IMDSv1 permitido', rec: 'http_tokens = "required".' },
];

// Regras de política (valem para qualquer bloco ou JSON de política dentro do .tf).
const REGRAS_POLITICA = [
  { regra: 'IAC-POLITICA-PRINCIPAL-ESTRELA', sev: 'CRITICA', re: /"Principal"\s*:\s*"\*"|"AWS"\s*:\s*"\*"|identifiers\s*=\s*\[\s*"\*"\s*\]/,
    titulo: 'Política de recurso com Principal *', rec: 'Restringir Principal e adicionar Condition (aws:PrincipalOrgID, aws:SourceArn).' },
  { regra: 'IAC-IAM-ACAO-ESTRELA', sev: 'CRITICA', re: /"Action"\s*:\s*"\*"|actions\s*=\s*\[\s*"\*"\s*\]/,
    titulo: 'Política IAM com Action *', rec: 'Listar apenas as ações necessárias.' },
  { regra: 'IAC-IAM-SERVICO-CURINGA', sev: 'MEDIA', re: /"Action"\s*:\s*\[?[^\]]*"[\w-]+:\*"|actions\s*=\s*\[[^\]]*"[\w-]+:\*"/s,
    titulo: 'Política IAM com curinga de serviço (svc:*)', rec: 'Trocar svc:* por ações específicas.' },
];

const REGRAS_CODIGO = [
  { regra: 'CODIGO-SEGREDO-AWS', sev: 'CRITICA', ext: /./, re: /AKIA[0-9A-Z]{16}/, titulo: 'Access key AWS no código', rec: 'Revogar a chave imediatamente e usar role/Secrets Manager.' },
  { regra: 'CODIGO-CHAVE-PRIVADA', sev: 'CRITICA', ext: /./, re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/, titulo: 'Chave privada versionada', rec: 'Remover do histórico (rotacionar) e usar Secrets Manager.' },
  { regra: 'CODIGO-SENHA-FIXA', sev: 'ALTA', ext: /\.(properties|ya?ml)$/, re: /^\s*[\w.-]*(password|senha|secret|token)[\w.-]*\s*[:=]\s*(?!\s*\$\{)(?!\s*$)["']?[^\s"'#]{4,}/im, titulo: 'Credencial fixa em configuração', rec: 'Ler de variável de ambiente / Secrets Manager.' },
  { regra: 'CODIGO-TLS-DESLIGADO', sev: 'ALTA', ext: /\.(java|kt)$/, re: /TrustAllCerts|X509TrustManager\s*\(\s*\)\s*\{|NoopHostnameVerifier|setHostnameVerifier\s*\(\s*\(\s*\w+\s*,\s*\w+\s*\)\s*->\s*true/, titulo: 'Validação TLS desligada', rec: 'Usar truststore padrão; nunca aceitar todos os certificados.' },
  { regra: 'CODIGO-SQL-CONCATENADO', sev: 'ALTA', ext: /\.(java|kt)$/, re: /(createQuery|createNativeQuery|executeQuery|prepareStatement|queryForObject|queryForList)\s*\(\s*"[^"]*"\s*\+/, titulo: 'SQL montado por concatenação', rec: 'Usar parâmetros nomeados / PreparedStatement.' },
  { regra: 'CODIGO-CORS-ABERTO', sev: 'MEDIA', ext: /\.(java|kt)$/, re: /allowedOrigins\s*\(\s*"\*"\s*\)|@CrossOrigin\s*(\(\s*\)|$|\(\s*origins\s*=\s*"\*")/m, titulo: 'CORS liberado para qualquer origem', rec: 'Listar origens permitidas explicitamente.' },
  { regra: 'CODIGO-ENDPOINT-ACTUATOR-EXPOSTO', sev: 'MEDIA', ext: /\.(properties|ya?ml)$/, re: /management\.endpoints\.web\.exposure\.include\s*[:=]\s*["']?\*|include:\s*["']?\*["']?\s*$/m, titulo: 'Todos os endpoints do Actuator expostos', rec: 'Expor só health/info; proteger o resto.' },
];

function linhaDe(conteudo, idx) { return conteudo.slice(0, idx).split('\n').length; }

export function avaliarEstatico() {
  const cfg = carregarConfig();
  const out = [];
  for (const repo of listarReposLocais(cfg)) {
    const ctx = { sigla: repo.sigla, repo: repo.nome };
    for (const arq of percorrerArquivos(repo.caminho, p => /\.(tf|java|kt|properties|ya?ml)$/i.test(p) && !/[\\/](test|tests)[\\/]/i.test(p))) {
      let c; try { c = fs.readFileSync(arq, 'utf8'); } catch { continue; }
      const rel = path.relative(repo.caminho, arq).replace(/\\/g, '/');
      if (arq.endsWith('.tf')) {
        for (const b of blocosTerraform(c)) {
          for (const r of REGRAS_TF) if (r.tipos.test(b.tipo) && r.teste(b)) {
            out.push(achado(r.regra, r.sev, `${repo.nome}:${rel}:${b.tipo}.${b.nome}`, r.titulo, `${rel}:${b.linha} ${b.tipo}.${b.nome}`, r.rec, ctx));
          }
        }
        for (const r of REGRAS_POLITICA) {
          const re = new RegExp(r.re.source, r.re.flags.includes('g') ? r.re.flags : r.re.flags + 'g');
          for (const m of c.matchAll(re)) {
            const ln = linhaDe(c, m.index);
            out.push(achado(r.regra, r.sev, `${repo.nome}:${rel}:${ln}`, r.titulo, `${rel}:${ln} ${m[0].replace(/\s+/g, ' ').slice(0, 120)}`, r.rec, ctx));
          }
        }
      } else {
        for (const r of REGRAS_CODIGO) {
          if (!r.ext.test(arq)) continue;
          const m = r.re.exec(c);
          if (!m) continue;
          const ln = linhaDe(c, m.index);
          const evid = r.regra.startsWith('CODIGO-SEGREDO') || r.regra === 'CODIGO-SENHA-FIXA' ? '(valor omitido)' : m[0].slice(0, 120);
          out.push(achado(r.regra, r.sev, `${repo.nome}:${rel}:${ln}`, r.titulo, `${rel}:${ln} ${evid}`, r.rec, ctx));
        }
      }
    }
  }
  gravarJson(path.join(pastaSaida(cfg, 4), 'parciais', 'estatico.json'), out);
  console.log(`estático: ${out.length} achado(s)`);
  return out;
}
