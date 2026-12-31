/** Capacidades efetivas no estágio atual: entrar ou não no Web.
 * Novos escopos devem nascer junto com a implementação e as Rules de cada módulo. */
export const PAPEIS_WEB=['responsavel','colaborador'];
export const PERMISSOES_WEB_ATUAIS=['acessar_web'];
export function papelValido(papel) {return PAPEIS_WEB.includes(papel);}
export function situacaoAcesso(ativo) {return ativo ? 'Ativo' : 'Desativado';}
export function podeConvidarColaborador(situacao,planoValido) {return situacao==='ativo' && planoValido;}
