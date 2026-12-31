/** MOBBI — contrato de comandos de Usuários (Fase 2).
 * Validação e planejamento puros: o mesmo contrato roda no Worker e no Firebase direto.
 */
import { CATALOGO } from '../../../apps/web/src/modules/usuarios/usuarios.model.mjs';

export const TIPOS_USUARIOS = Object.freeze({
  PERMISSOES_SALVAR: 'usuarios.permissoes.salvar',
  CONVITE_AUTORIZAR: 'usuarios.convite.autorizar',
  CONVITE_REVOGAR: 'usuarios.convite.revogar',
  ACESSO_ALTERAR: 'usuarios.acesso.alterar',
  CADASTRO_SALVAR: 'usuarios.cadastro.salvar',
  REVOGAR_DEFINITIVO: 'usuarios.revogar.definitivo',
});

const EMAIL = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const permitidas = new Set(CATALOGO.flatMap(g => g.acoes.map(([id]) => id)));

/** Mantém somente IDs do catálogo real, sem duplicar. */
export function propostasPermissoes(v) {
  return Array.isArray(v) ? [...new Set(v.filter(p => typeof p === 'string' && permitidas.has(p)))] : [];
}

function texto(v, min, max) {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (t.length < min || t.length > max) return null;
  return t;
}

function emailValido(v) {
  const e = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (!EMAIL.test(e) || e.length > 160) throw Error('E-mail inválido.');
  return e;
}

function uidValido(v) {
  if (typeof v !== 'string' || !ID.test(v)) throw Error('Colaborador inválido.');
  return v;
}

export function validarParametrosUsuarios(tipo, parametros) {
  if (!parametros || typeof parametros !== 'object' || Array.isArray(parametros)) throw Error('Parâmetros inválidos.');
  if (tipo === TIPOS_USUARIOS.PERMISSOES_SALVAR) {
    const email = emailValido(parametros.email);
    if (!Array.isArray(parametros.permissoes)) throw Error('Permissões inválidas.');
    return { email, permissoes: propostasPermissoes(parametros.permissoes) };
  }
  if (tipo === TIPOS_USUARIOS.CONVITE_AUTORIZAR) {
    const email = emailValido(parametros.email);
    const nome = texto(parametros.nome, 2, 80);
    if (!nome) throw Error('Nome inválido.');
    const funcao = typeof parametros.funcao === 'string' ? parametros.funcao.trim() : '';
    if (funcao.length > 60) throw Error('Função inválida.');
    const nomeEstabelecimento = typeof parametros.nomeEstabelecimento === 'string' ? parametros.nomeEstabelecimento.trim() : '';
    if (!nomeEstabelecimento || nomeEstabelecimento.length > 120) throw Error('Nome do estabelecimento inválido.');
    if (!Array.isArray(parametros.permissoes)) throw Error('Permissões inválidas.');
    return { email, nome, funcao, nomeEstabelecimento, permissoes: propostasPermissoes(parametros.permissoes), reautorizar: parametros.reautorizar === true };
  }
  if (tipo === TIPOS_USUARIOS.CONVITE_REVOGAR) {
    return { email: emailValido(parametros.email) };
  }
  if (tipo === TIPOS_USUARIOS.ACESSO_ALTERAR) {
    const alvoUid = uidValido(parametros.alvoUid);
    const email = emailValido(parametros.email);
    if (typeof parametros.ativo !== 'boolean') throw Error('Situação inválida.');
    return { alvoUid, email, ativo: parametros.ativo };
  }
  if (tipo === TIPOS_USUARIOS.CADASTRO_SALVAR) {
    const alvoUid = uidValido(parametros.alvoUid);
    const email = emailValido(parametros.email);
    const nome = texto(parametros.nome, 2, 80);
    if (!nome) throw Error('Nome inválido.');
    const funcao = typeof parametros.funcao === 'string' ? parametros.funcao.trim() : '';
    if (funcao.length > 60) throw Error('Função inválida.');
    return { alvoUid, email, nome, funcao };
  }
  if (tipo === TIPOS_USUARIOS.REVOGAR_DEFINITIVO) {
    const alvoUid = uidValido(parametros.alvoUid);
    const email = emailValido(parametros.email);
    return { alvoUid, email };
  }
  throw Error('Comando de usuários desconhecido.');
}

function equipePronta(e) {
  if (!e || e.fase !== 'pronto' || !Array.isArray(e.emails) || !Number.isInteger(e.limite)) throw Error('O Core ainda precisa preparar a gestão da equipe.');
  return e;
}

export function planejarUsuarios(tipo, parametros, estado = {}, { tenant, uid, agora = Date.now(), eventoId } = {}) {
  if (tipo === TIPOS_USUARIOS.PERMISSOES_SALVAR) {
    const v = estado.convite;
    if (!v || v.estabelecimentoId !== tenant || v.email !== parametros.email || v.papel !== 'colaborador' || v.gestaoWeb !== true || !['pendente', 'aceito'].includes(v.situacao)) throw Error('Colaborador não elegível.');
    return {
      dados: { escritas: [{ path: `convitesWeb/${parametros.email}`, dados: { permissoesPropostas: parametros.permissoes, permissoesAtualizadasPor: uid, atualizadoEm: agora }, existe: true }] },
      resultado: { email: parametros.email, permissoes: parametros.permissoes },
    };
  }
  if (tipo === TIPOS_USUARIOS.CONVITE_AUTORIZAR) {
    const equipe = equipePronta(estado.equipe);
    if (parametros.reautorizar) {
      const anterior = estado.convite;
      if (!anterior || anterior.estabelecimentoId !== tenant || anterior.situacao !== 'revogado' || anterior.aceitoPorUid) throw Error('Acesso definitivo revogado ou convite não elegível.');
    } else {
      if (equipe.emails.includes(parametros.email)) throw Error('Este e-mail já ocupa uma vaga.');
      if (equipe.emails.length >= equipe.limite) throw Error('Limite de colaboradores atingido.');
    }
    const emails = parametros.reautorizar ? equipe.emails : [...equipe.emails, parametros.email];
    const dadosConvite = { nomeEstabelecimento: parametros.nomeEstabelecimento, nome: parametros.nome, funcao: parametros.funcao, gestaoWeb: true, permissoesPropostas: parametros.permissoes, situacao: 'pendente', atualizadoEm: agora };
    const escritas = [];
    if (parametros.reautorizar) {
      escritas.push({ path: `convitesWeb/${parametros.email}`, dados: dadosConvite, existe: true });
    } else {
      escritas.push({ path: `convitesWeb/${parametros.email}`, dados: { ...dadosConvite, email: parametros.email, estabelecimentoId: tenant, papel: 'colaborador', criadoPor: uid, criadoEm: agora }, existe: false });
    }
    escritas.push({ path: `estabelecimentos/${tenant}/gestaoUsuarios/atual`, dados: { ...equipe, emails, emailAlterado: parametros.email, operacao: 'autorizar', eventoId, atualizadoEm: agora }, existe: true });
    escritas.push({ path: `primeiroAcessoConsulta/${parametros.email}`, dados: { email: parametros.email, situacao: 'pendente', atualizadoEm: agora }, existe: estado.consulta !== null && estado.consulta !== undefined });
    escritas.push({ path: `estabelecimentos/${tenant}/historicoAcessos/${eventoId}`, dados: { tipo: 'convite_criado', atorUid: uid, emailAlvo: parametros.email, criadoEm: agora }, existe: false });
    return { dados: { escritas }, resultado: { email: parametros.email, operacao: 'autorizar' } };
  }
  if (tipo === TIPOS_USUARIOS.CONVITE_REVOGAR) {
    const equipe = equipePronta(estado.equipe);
    if (!equipe.emails.includes(parametros.email)) throw Error('O convite não ocupa mais uma vaga.');
    const emails = equipe.emails.filter(v => v !== parametros.email);
    const escritas = [
      { path: `convitesWeb/${parametros.email}`, dados: { situacao: 'revogado', atualizadoEm: agora }, existe: true },
      { path: `estabelecimentos/${tenant}/gestaoUsuarios/atual`, dados: { ...equipe, emails, emailAlterado: parametros.email, operacao: 'revogar', eventoId, atualizadoEm: agora }, existe: true },
      { path: `primeiroAcessoConsulta/${parametros.email}`, dados: { email: parametros.email, situacao: 'revogado', atualizadoEm: agora }, existe: estado.consulta !== null && estado.consulta !== undefined },
      { path: `estabelecimentos/${tenant}/historicoAcessos/${eventoId}`, dados: { tipo: 'convite_revogado', atorUid: uid, emailAlvo: parametros.email, criadoEm: agora }, existe: false },
    ];
    return { dados: { escritas }, resultado: { email: parametros.email, operacao: 'revogar' } };
  }
  if (tipo === TIPOS_USUARIOS.ACESSO_ALTERAR) {
    if (parametros.alvoUid === uid) throw Error('Colaborador inválido.');
    const v = estado.acesso, cv = estado.convite, e = estado.equipe;
    if (v?.uid !== parametros.alvoUid || v.email !== parametros.email || v.estabelecimentoId !== tenant || v.papel !== 'colaborador' || v.gestaoWeb !== true || v.ativo !== !parametros.ativo || cv?.email !== parametros.email || cv.estabelecimentoId !== tenant || cv.papel !== 'colaborador' || cv.gestaoWeb !== true || cv.situacao !== 'aceito' || cv.aceitoPorUid !== parametros.alvoUid || e?.fase !== 'pronto' || !Array.isArray(e.emails) || !e.emails.includes(parametros.email)) throw Error('O acesso mudou ou não é elegível. Atualize a equipe.');
    const escritas = [
      { path: `acessosWeb/${parametros.alvoUid}`, dados: { ativo: parametros.ativo, eventoGestaoId: eventoId, atualizadoEm: agora }, existe: true },
      { path: `estabelecimentos/${tenant}/historicoAcessos/${eventoId}`, dados: { tipo: parametros.ativo ? 'acesso_reativado' : 'acesso_desativado', atorUid: uid, uidAlvo: parametros.alvoUid, emailAlvo: parametros.email, criadoEm: agora }, existe: false },
    ];
    return { dados: { escritas }, resultado: { alvoUid: parametros.alvoUid, ativo: parametros.ativo } };
  }
  if (tipo === TIPOS_USUARIOS.CADASTRO_SALVAR) {
    const v = estado.convite, e = estado.equipe;
    if (v?.email !== parametros.email || v.estabelecimentoId !== tenant || v.papel !== 'colaborador' || v.gestaoWeb !== true || !['pendente', 'aceito'].includes(v.situacao) || e?.fase !== 'pronto' || !Array.isArray(e.emails) || !e.emails.includes(parametros.email)) throw Error('Colaborador não elegível.');
    const escritas = [{ path: `convitesWeb/${parametros.email}`, dados: { nome: parametros.nome, funcao: parametros.funcao, atualizadoEm: agora }, existe: true }];
    if (v.situacao === 'aceito') {
      if (v.aceitoPorUid !== parametros.alvoUid) throw Error('Vínculo mudou.');
      const a = estado.acesso;
      if (a?.uid !== parametros.alvoUid || a.email !== parametros.email || a.estabelecimentoId !== tenant || a.papel !== 'colaborador' || a.gestaoWeb !== true || a.revogado === true) throw Error('Vínculo não elegível.');
      escritas.push({ path: `acessosWeb/${parametros.alvoUid}`, dados: { nome: parametros.nome, funcao: parametros.funcao, atualizadoEm: agora }, existe: true });
    }
    return { dados: { escritas }, resultado: { email: parametros.email, nome: parametros.nome, funcao: parametros.funcao } };
  }
  if (tipo === TIPOS_USUARIOS.REVOGAR_DEFINITIVO) {
    if (parametros.alvoUid === uid) throw Error('Colaborador inválido.');
    const v = estado.acesso, cv = estado.convite, e = estado.equipe;
    if (v?.uid !== parametros.alvoUid || v.email !== parametros.email || v.estabelecimentoId !== tenant || v.papel !== 'colaborador' || v.gestaoWeb !== true || v.revogado === true || cv?.email !== parametros.email || cv.estabelecimentoId !== tenant || cv.papel !== 'colaborador' || cv.gestaoWeb !== true || cv.situacao !== 'aceito' || cv.aceitoPorUid !== parametros.alvoUid || e?.fase !== 'pronto' || !Array.isArray(e.emails) || !e.emails.includes(parametros.email)) throw Error('Vínculo não elegível.');
    const emails = e.emails.filter(v => v !== parametros.email);
    const escritas = [
      { path: `acessosWeb/${parametros.alvoUid}`, dados: { ativo: false, revogado: true, revogadoEm: agora, atualizadoEm: agora }, existe: true },
      { path: `convitesWeb/${parametros.email}`, dados: { situacao: 'revogado', atualizadoEm: agora }, existe: true },
      { path: `estabelecimentos/${tenant}/gestaoUsuarios/atual`, dados: { ...e, emails, emailAlterado: parametros.email, operacao: 'revogar_definitivo', eventoId, atualizadoEm: agora }, existe: true },
      { path: `primeiroAcessoConsulta/${parametros.email}`, dados: { email: parametros.email, situacao: 'revogado', atualizadoEm: agora }, existe: estado.consulta !== null && estado.consulta !== undefined },
      { path: `estabelecimentos/${tenant}/historicoAcessos/${eventoId}`, dados: { tipo: 'convite_revogado', atorUid: uid, emailAlvo: parametros.email, criadoEm: agora }, existe: false },
    ];
    return { dados: { escritas }, resultado: { alvoUid: parametros.alvoUid, email: parametros.email, operacao: 'revogar_definitivo' } };
  }
  throw Error('Comando de usuários desconhecido.');
}
