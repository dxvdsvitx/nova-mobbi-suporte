/** Etapa 2.2 — um responsável por estabelecimento até a gestão de usuários da 2.3. */
export const PAPEL_INICIAL = 'responsavel';
export function normalizarEmailConvite(value) {
  return String(value ?? '').trim().toLowerCase();
}
export function emailConviteValido(value) {
  const email = normalizarEmailConvite(value);
  // Os IDs de documentos não admitem barras; restringimos o formato do convite.
  return email.length >= 5 && email.length <= 160
    && /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email);
}
export function conviteDisponivel(convite, agora = Date.now()) {
  return Boolean(convite && convite.situacao === 'pendente'
    && typeof convite.estabelecimentoId === 'string');
}
export function descreverConvite(convite, agora = Date.now()) {
  if (!convite) return 'Ainda não autorizado';
  if (convite.situacao === 'aceito') return 'Primeiro acesso concluído';
  if (convite.situacao === 'revogado') return 'Autorização revogada';
  if (!conviteDisponivel(convite, agora)) return 'Autorização indisponível';
  return 'Aguardando primeiro acesso';
}
