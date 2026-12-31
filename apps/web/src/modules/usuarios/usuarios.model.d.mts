export type SituacaoUsuario='ativo'|'pendente'|'bloqueado'|'revogado';
export type UsuarioUx={id:string;nome:string;email:string;papel:'responsavel'|'colaborador';funcao:string;situacao:SituacaoUsuario;permissoes:string[];gestaoWeb?:boolean;revogacaoDefinitiva?:boolean};
export type Perfil='atendimento'|'cozinha'|'personalizado';
export const USUARIOS_HOME:string;
export function podeGerenciarUsuarios(papel:string):boolean;
export const CATALOGO:ReadonlyArray<{id:string;label:string;acoes:ReadonlyArray<readonly [string,string]>}>;
export const PERFIS:Readonly<Record<Perfil,readonly string[]>>;
export const STATUS:Readonly<Record<SituacaoUsuario,string>>;
export function filtrarUsuarios(usuarios:UsuarioUx[],busca?:string,situacao?:string):UsuarioUx[];
export function ocupacao(usuarios:UsuarioUx[],limite:number):{usado:number;limite:number;livre:number};
export function validarNovoUsuario(usuarios:UsuarioUx[],dados:{nome:string;email:string;funcao?:string},limite:number):string;
export function criarPrevia():UsuarioUx[];

export const CATALOGO_MOVIMENTACOES_PREVISTO:readonly (readonly [string,string])[];

export const CATALOGO_CONCILIACAO_PREVISTO:readonly (readonly [string,string])[];

export const PERMISSAO_VISAO_GERAL_PREVISTA:readonly [string,string];

export const CATALOGO_DELIVERY_PREVISTO:readonly (readonly [string,string])[];
