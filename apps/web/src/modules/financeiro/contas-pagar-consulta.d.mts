import type {ConsultaPagar,PaginaPagar,CursorPagar,RespostaPagar} from './contas-pagar.service';
export function juntarPaginasPagar(primeira:RespostaPagar,buscar:(cursor:CursorPagar)=>Promise<RespostaPagar>):Promise<RespostaPagar>;
export function mesclarConsultaPagar(anterior:ConsultaPagar|undefined,r:PaginaPagar):ConsultaPagar;
