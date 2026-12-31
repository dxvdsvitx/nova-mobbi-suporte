import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {getAuth} from 'firebase/auth';
import {getWebFirebaseApp} from '../../services/firebase-auth';
import {getWebFirestore} from '../../services/firebase-firestore';
import {abrirCaixa,fecharCaixa,lerControleCaixa,lerSessaoCaixa} from './caixa.firestore.mjs';
import {fechamentoAtivo,operarExpedienteWeb,type ResumoExpediente} from './caixa-expediente.service';
import {abrirCaixaIntegrado3H1} from './caixa-3h1.service';
import {relerCaixaConfirmado} from './caixa-pos-operacao.mjs';
import {pilotoCaixaHabilitado,conferirParCaixa,tentativaCaixaReal,apresentarCaixaReal,type ParCaixa} from './caixa-real.model.mjs';
import type {CaixaUxEstado} from './caixa-ux.model.mjs';
import type {TentativaCaixa} from './caixa.model.mjs';
type Acao='abrir'|'fechar';
type Real={integrado:boolean;resumo:ResumoExpediente|null;consultarFechamento:()=>Promise<boolean>;habilitado:boolean;estado:CaixaUxEstado|null;ocupado:boolean;aviso:string;bloqueiaFechar:boolean;pendente:Acao|null;consultar:()=>Promise<void>;operar:(acao:Acao)=>Promise<void>};
const Context=createContext<Real>({integrado:false,resumo:null,consultarFechamento:async()=>false,habilitado:false,estado:null,ocupado:false,aviso:'',bloqueiaFechar:false,pendente:null,consultar:async()=>{},operar:async()=>{}});
export const useCaixaReal=()=>useContext(Context);
export function CaixaRealProvider({children,tenant,uid,papel,nome,area}:{children:ReactNode;tenant:string;uid:string;papel:string;nome:string;area:'inicio'|'pedidos'|'outra'}){
  const habilitado=pilotoCaixaHabilitado({dev:import.meta.env.DEV,criacao:import.meta.env.VITE_MOBBI_PEDIDOS_CRIACAO_ATIVA,integracao:import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO,ativo:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_ATIVO,numeracao:import.meta.env.VITE_MOBBI_NUMERACAO_CAIXA_ATIVA,tenant:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_TENANT,uid:import.meta.env.VITE_MOBBI_CAIXA_PILOTO_UID},tenant,uid,papel);
  const [par,setPar]=useState<ParCaixa|null>(null),[ocupado,setOcupado]=useState(false),[aviso,setAviso]=useState(''),[pendente,setPendente]=useState<Acao|null>(null);
  const integrado=fechamentoAtivo()&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1';
  const [resumo,setResumo]=useState<ResumoExpediente|null>(null);
  const trava=useRef(false),montado=useRef(false),tentativa=useRef<{acao:Acao;dados:TentativaCaixa&{revisaoEsperada?:number}}|null>(null);
  useEffect(()=>{montado.current=true;return()=>{montado.current=false;};},[]);
  const conferir=useCallback(()=>{if(!habilitado||!montado.current||getAuth(getWebFirebaseApp()).currentUser?.uid!==uid)throw Error('Sessão alterada. Entre novamente.');},[habilitado,uid]);
  const ler=useCallback(async()=>{conferir();const db=getWebFirestore(),c=await lerControleCaixa(db,tenant);conferir();const s=c?await lerSessaoCaixa(db,tenant,c.sessaoId):null;conferir();return conferirParCaixa(c,s);},[conferir,tenant]);
  const consultar=useCallback(async()=>{
    if(!habilitado||trava.current)return;trava.current=true;setOcupado(true);setAviso('');
    try{const lido=await ler();if(montado.current){setPar(lido);if(tentativa.current)setAviso('Situação consultada. Retente a mesma operação para recuperar a confirmação.');}}
    catch{if(montado.current){setPar(null);setAviso('Não foi possível consultar o caixa no servidor. Consulte novamente.');}}
    finally{trava.current=false;if(montado.current)setOcupado(false);}
  },[habilitado,ler]);
  // Somente ao entrar em Início/Pedidos. Sem consultas de histórico, timers ou listeners.
  useEffect(()=>{if(habilitado&&area!=='outra')void consultar();},[habilitado,area,consultar]);
  async function consultarFechamento(){
    if(!integrado||!par?.controle||par.controle.situacao!=='aberto'||trava.current)return false;
    trava.current=true;setOcupado(true);setResumo(null);setAviso('');
    try{const r=await operarExpedienteWeb(tenant,uid,{sessaoId:par.controle.sessaoId,versaoEsperada:par.controle.versao},'consultar',conferir);if(montado.current)setResumo(r.resumo??null);return montado.current&&!!r.resumo;}
    catch(e){if(montado.current)setAviso(e instanceof Error?e.message:'Resumo indisponível.');return false;}
    finally{trava.current=false;if(montado.current)setOcupado(false);}
  }
  async function operar(acao:Acao){
    if(!habilitado||trava.current||(!integrado&&import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'))return;
    if(tentativa.current&&tentativa.current.acao!==acao)return;
    if(!tentativa.current&&(!par||(integrado&&acao==='fechar'&&!resumo)))return;
    trava.current=true;setOcupado(true);setAviso('');
    try{
      conferir();const db=getWebFirestore();
      if(!tentativa.current){const dados=integrado&&acao==='fechar'&&par?.controle?.situacao==='aberto'?{sessaoId:par.controle.sessaoId,versaoEsperada:par.controle.versao,revisaoEsperada:resumo!.revisao}:tentativaCaixaReal(par!,acao,()=>crypto.randomUUID());tentativa.current={acao,dados};setPendente(acao);}
      const t=tentativa.current;
      if(integrado)await operarExpedienteWeb(tenant,uid,t.dados,t.acao,conferir);
      else if(t.acao==='abrir'&&import.meta.env.VITE_MOBBI_CAIXA_3H1_ATIVA==='1')await abrirCaixaIntegrado3H1(tenant,uid,t.dados,conferir);
      else await (t.acao==='abrir'?abrirCaixa:fecharCaixa)(db,tenant,uid,t.dados,conferir);
      // A escrita já foi confirmada. A recuperação abaixo é exclusivamente de leitura.
      tentativa.current=null;if(montado.current){setPendente(null);setResumo(null);}
      try{const lido=integrado?await relerCaixaConfirmado(ler,t.dados,t.acao,conferir):await ler();conferir();if(montado.current)setPar(lido);}
      catch{if(montado.current){setPar(null);setAviso('Operação confirmada. Não foi possível atualizar a situação. Consulte novamente.');}}
    }catch(e){if(montado.current){setPar(null);const codigo=typeof e==='object'&&e!==null&&'codigo' in e?String(e.codigo):'';
      // Erros de domínio são retornados antes do commit; operação não executada nesta tentativa.
      // Em caso de erro de transporte/SDK, manter a mesma chave até recuperação explícita.
      if(['versao_alterada','caixa_aberto','integracao_pendente','conflito_tentativa','sessao_ausente','caixa_3h1_divergente','nao_autorizado','caixa_pedidos_ativos','caixa_pendencias','caixa_contingencia','caixa_limite','caixa_inconsistente','caixa_off'].includes(codigo)){tentativa.current=null;setPendente(null);setAviso(e instanceof Error?e.message:'Operação não concluída. Consulte a situação atual do caixa.');}
      else setAviso(tentativa.current?'Não foi possível confirmar a operação. Retente com os mesmos dados ou consulte a situação.':'Não foi possível iniciar a operação. Consulte novamente.');}}
    finally{trava.current=false;if(montado.current)setOcupado(false);}
  }
  return <Context.Provider value={{integrado,resumo,consultarFechamento,habilitado,estado:habilitado&&par?apresentarCaixaReal(par,uid,nome):null,ocupado,aviso,bloqueiaFechar:!integrado&&(import.meta.env.VITE_MOBBI_PEDIDOS_CICLO_3H2_ATIVO==='1'||!!par?.sessao&&par.sessao.ultimoNumeroPedido>0),pendente,consultar,operar}}>{children}</Context.Provider>;
}
