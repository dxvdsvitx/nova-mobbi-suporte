export const TIPOS_CONFIGURACOES: Readonly<{ DADOS_SALVAR: 'configuracoes.dados.salvar' }>;
export type TipoConfiguracoes = 'configuracoes.dados.salvar';
export function dadosLojaValidos(d: unknown, t: string): boolean;
export function validarParametrosConfiguracoes(tipo: string, parametros: unknown): { revisao: number; nome: string; endereco: unknown; localizacao: unknown };
export function planejarConfiguracoes(tipo: string, parametros: Record<string, unknown>, estado?: { ant?: unknown }, opcoes?: { tenant?: string; uid?: string; agora?: number }): { dados: Record<string, unknown>; arquivarFrete: boolean; resultado: Record<string, unknown> };
