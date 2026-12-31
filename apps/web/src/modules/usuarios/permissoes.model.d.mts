import type {VinculoWeb} from '../../services/acesso-estabelecimento';
export function permissoesDoVinculo(v:VinculoWeb,c:unknown):string[]|null;
export function modulosAutorizados(permissoes:string[]):{permissao:string;label:string;href:string;icon:'home'|'receipt'|'store'|'bike'|'settings'}[];
export function permissaoConcedida(permissoes:readonly string[]|null,acao:string):boolean;
export function avaliarAcaoColaborador(vinculo:VinculoWeb,convite:unknown,acao:string,piloto3CD?:boolean):{permitido:boolean;motivo:string|null};
export function permissaoBasicaModulo(modulo:string,independente?:boolean):string|null;
export function selecionarModulo(permissoes:readonly string[],modulo:string,habilitar:boolean,independente?:boolean):string[];
export function selecionarAcaoModulo(permissoes:readonly string[],modulo:string,acao:string,habilitar:boolean,independente?:boolean):string[];
