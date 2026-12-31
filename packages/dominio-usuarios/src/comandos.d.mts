export const TIPOS_USUARIOS: Readonly<{
  PERMISSOES_SALVAR: 'usuarios.permissoes.salvar';
  CONVITE_AUTORIZAR: 'usuarios.convite.autorizar';
  CONVITE_REVOGAR: 'usuarios.convite.revogar';
  ACESSO_ALTERAR: 'usuarios.acesso.alterar';
  CADASTRO_SALVAR: 'usuarios.cadastro.salvar';
  REVOGAR_DEFINITIVO: 'usuarios.revogar.definitivo';
}>;
export type TipoUsuarios = 'usuarios.permissoes.salvar' | 'usuarios.convite.autorizar' | 'usuarios.convite.revogar' | 'usuarios.acesso.alterar' | 'usuarios.cadastro.salvar' | 'usuarios.revogar.definitivo';
export function propostasPermissoes(v: unknown): string[];
export function validarParametrosUsuarios(tipo: string, parametros: unknown): Record<string, unknown>;
export function planejarUsuarios(tipo: string, parametros: Record<string, unknown>, estado?: Record<string, unknown>, opcoes?: { tenant?: string; uid?: string; agora?: number; eventoId?: string }): { dados: Record<string, unknown>; resultado: Record<string, unknown> };
