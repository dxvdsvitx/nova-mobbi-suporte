import {createContext,useContext,useLayoutEffect,useState,type ReactNode} from 'react';
import {observarPendencias} from './avisosFinanceiros.service';
import {observarCiencia,marcarCiencia} from './ciencia.service';
import {aplicarCiencia,type CienciasNotificacoes} from './ciencia.model.mjs';
import {observarPreferenciasNotificacoes,preferenciasNotificacoesAtivas} from './preferenciasNotificacoes.service';
import {TIPOS_FINANCEIROS_ATIVOS,TIPOS_FINANCEIROS_AGRUPADOS,type TipoAvisoFinanceiro} from './catalogo.model.mjs';
import {TIPOS_FINANCEIROS_LEGADOS,TIPOS_FINANCEIROS_NOVOS,type PreferenciasNotificacoes} from './preferenciasNotificacoes.model.mjs';
import {carregarAgrupados,podeVerAgrupado,type AcessoAgrupados,type TipoAgrupado} from './avisosAgrupados.service';
import {calcularAvisoAgrupado,type AvisoAgrupado} from './agrupadoFinanceiro.model.mjs';
import type {EventoFinanceiro,AvisoFinanceiro} from './avisosFinanceiros.model.mjs';
type AvisoFin=AvisoFinanceiro|AvisoAgrupado;
type CentralFinanceira={avisos:AvisoFin[];pronto:boolean;erro:string;ler:(id:string)=>void;lerTodos:()=>void};
const Context=createContext<CentralFinanceira|null>(null);
export function useNotificacoesFinanceiras(){return useContext(Context);}
// Ausência do documento: padrão por papel/autorização (responsável com acesso à
// subseção recebe os 3 novos; colaborador mantém desabilitado até autorização).
function financeiroEfetivo(prefs:PreferenciasNotificacoes|null|undefined,acesso:AcessoAgrupados):TipoAvisoFinanceiro[]{
 if(prefs&&Array.isArray(prefs.financeiro))return prefs.financeiro;
 return [...TIPOS_FINANCEIROS_LEGADOS,...TIPOS_FINANCEIROS_NOVOS.filter(t=>acesso.responsavel===true&&podeVerAgrupado(t as TipoAgrupado,acesso))];
}
export function NotificacoesFinanceirasProvider({tenant,uid,ativo,caixaAberto,responsavel=false,permissoes=[],children}:{tenant:string;uid:string;ativo:boolean;caixaAberto:string|null;responsavel?:boolean;permissoes?:string[];children:ReactNode}){
 if(!ativo||!preferenciasNotificacoesAtivas(tenant))return <Context.Provider value={null}>{children}</Context.Provider>;
 return <Sessao key={`${tenant}:${uid}`} tenant={tenant} uid={uid} caixaAberto={caixaAberto} responsavel={responsavel} permissoes={permissoes}>{children}</Sessao>;
}
function Sessao({tenant,uid,caixaAberto,responsavel,permissoes,children}:{tenant:string;uid:string;caixaAberto:string|null;responsavel:boolean;permissoes:string[];children:ReactNode}){
 const [prefs,setPrefs]=useState<PreferenciasNotificacoes|null|undefined>(undefined);
 const [estado,setEstado]=useState<{avisos:AvisoFin[];pronto:boolean;erro:string}>({avisos:[],pronto:false,erro:''});
 const [acoes,setAcoes]=useState<{ler:(id:string)=>void;lerTodos:()=>void}>({ler:()=>{},lerTodos:()=>{}});
 useLayoutEffect(()=>{let vivo=true;const stop=observarPreferenciasNotificacoes(tenant,uid,v=>{if(vivo)setPrefs(v);});return()=>{vivo=false;stop();};},[tenant,uid]);
 const acesso:AcessoAgrupados={responsavel,permissoes};
 const efetivo=financeiroEfetivo(prefs,acesso);
 const tiposAtivos=efetivo.filter(t=>TIPOS_FINANCEIROS_ATIVOS.includes(t));
 const tiposAgrupados=efetivo.filter(t=>TIPOS_FINANCEIROS_AGRUPADOS.includes(t)) as TipoAgrupado[];
 const chave=prefs===undefined?'':JSON.stringify([tiposAtivos,tiposAgrupados]);
 const chaveAcesso=JSON.stringify([responsavel,[...permissoes].sort()]);
 useLayoutEffect(()=>{
  setEstado({avisos:[],pronto:false,erro:''});setAcoes({ler:()=>{},lerTodos:()=>{}});if(!chave)return;
  const [ativos,agrupadosTipos]=JSON.parse(chave) as [TipoAvisoFinanceiro[],TipoAgrupado[]];
  let vivo=true,ciencias:CienciasNotificacoes|null=null,erro='',erroAgrupados='';
  const partes=ativos.map(tipo=>({tipo,lista:null as EventoFinanceiro[]|null}));
  let pendencias:Partial<Record<TipoAgrupado,string[]>>={};
  const pronto=()=>ciencias!==null&&partes.every(p=>p.lista!==null);
  const avisosAgrupados=():AvisoAgrupado[]=>{
   const saida:AvisoAgrupado[]=[];
   for(const tipo of agrupadosTipos){
    const lista=pendencias[tipo];if(!lista)continue;
    const id=`fin-grupo-${tipo}`,reg=ciencias?.[id];
    const aviso=calcularAvisoAgrupado({tipo,pendencias:lista,agora:Date.now(),lido:!!reg,marcadorLido:reg?.marcador??''});
    if(aviso)saida.push(aviso);
   }
   return saida;
  };
  const combinar=()=>[...aplicarCiencia(partes.flatMap(p=>p.lista??[]),ciencias),...avisosAgrupados()].sort((a,b)=>b.data-a.data||a.id.localeCompare(b.id));
  function publicar(){if(vivo)setEstado({avisos:pronto()?combinar():[],pronto:pronto(),erro:erro||erroAgrupados});}
  const falha=()=>{if(vivo){erro='Não foi possível confirmar os avisos financeiros.';publicar();}};
  const stops=partes.map(p=>observarPendencias(tenant,p.tipo,caixaAberto,v=>{if(vivo){p.lista=v;publicar();}},()=>{p.lista=null;falha();}));
  stops.push(observarCiencia(tenant,uid,c=>{if(vivo){ciencias=c;publicar();}},()=>{ciencias=null;falha();}));
  // Agrupados: reaproveita CAR/CAP/Conciliação; recalcula ao abrir, ao invalidar
  // o cache financeiro e no próximo dia local. Sem polling.
  let timerDia:ReturnType<typeof setTimeout>|null=null;
  const recarregar=()=>{if(!agrupadosTipos.length)return;void carregarAgrupados(tenant,uid,acesso,agrupadosTipos).then(r=>{if(vivo){pendencias=r.pendencias;erroAgrupados=Object.values(r.estados).some(e=>e==='indisponivel')?'Não foi possível confirmar os avisos financeiros.':'';publicar();}}).catch(()=>{if(vivo){erroAgrupados='Não foi possível confirmar os avisos financeiros.';publicar();}});};
  recarregar();
  const eventos=['mobbi:modo-financeiro','mobbi:invalidar-car','mobbi:invalidar-visao-geral','mobbi:diario-financeiro-local'];
  for(const ev of eventos)window.addEventListener(ev,recarregar);
  const agora=new Date();const meiaNoite=new Date(agora.getFullYear(),agora.getMonth(),agora.getDate()+1,0,0,5);
  timerDia=setTimeout(recarregar,Math.max(1000,meiaNoite.getTime()-agora.getTime()));
  function marcar(ids?:string[]){if(!vivo||!pronto())return;const lista=combinar(),visiveis=lista.map(a=>a.id),naoLidos=new Set(lista.filter(a=>!a.lida).map(a=>a.id)),alvos=(ids??visiveis).filter(id=>visiveis.includes(id)&&naoLidos.has(id));if(!alvos.length)return;const marcadores:Record<string,string>={};for(const a of avisosAgrupados())if(alvos.includes(a.id))marcadores[a.id]=a.marcador;void marcarCiencia(tenant,uid,alvos,visiveis,marcadores).catch(falha);}
  setAcoes({ler:id=>marcar([id]),lerTodos:()=>marcar()});
  return()=>{vivo=false;if(timerDia!==null)clearTimeout(timerDia);for(const ev of eventos)window.removeEventListener(ev,recarregar);stops.forEach(s=>s());};
 },[tenant,uid,chave,caixaAberto,chaveAcesso]);
 return <Context.Provider value={{...estado,...acoes}}>{children}</Context.Provider>;
}