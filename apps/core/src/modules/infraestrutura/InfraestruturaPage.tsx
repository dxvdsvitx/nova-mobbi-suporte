import {SeletorModoContingencia} from './SeletorModoContingencia';
import { useState } from 'react';
import { Button, DataTable, InlineNotice, Modal, SectionHeader, StatusBadge, TabNav, TextAreaField } from '@mobbi/ui';
import { CORE_INFRAESTRUTURA, irParaCore } from '../estabelecimentos/core-routes.mjs';
import { estadoInicialContingencia, MOTIVO_MAX, normalizarMotivo, transicaoPrevia } from './contingencia.model.mjs';
import './infraestrutura.css';
import { controleRealHabilitado } from './contingencia-real.service';
import { ControleContingenciaReal } from './ControleContingenciaReal';

const URL_PREVIA = `${CORE_INFRAESTRUTURA}?previa=contingencia`;
const dataHora = new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'});

/** A prévia DEV permanece isolada; a flag real está OFF por padrão. */
export function InfraestruturaPage({previa}:{previa:boolean}) {
  return controleRealHabilitado() && !(import.meta.env.DEV && previa)
    ? <ControleContingenciaReal/> : <InfraestruturaPrevia previa={previa}/>;
}
function InfraestruturaPrevia({previa}:{previa:boolean}) {
  const simulacao = import.meta.env.DEV && previa;
  const [estado,setEstado]=useState(estadoInicialContingencia);
  const [acao,setAcao]=useState<boolean|null>(null);
  const [motivo,setMotivo]=useState('');
  const ativa=simulacao && estado.ativa;
  const historico=simulacao ? estado.historico : [];
  function fechar() { setAcao(null); setMotivo(''); }
  function abrir() { if (!simulacao) return; setMotivo(''); setAcao(!ativa); }
  function confirmar() {
    if (!simulacao || acao===null || !normalizarMotivo(motivo)) return;
    const agora=Date.now();
    setEstado(anterior=>transicaoPrevia(anterior,{previa:simulacao,ativa:acao,motivo,agora}));
    fechar();
  }
  const href=simulacao ? URL_PREVIA : CORE_INFRAESTRUTURA;
  return <div className="core-infra">
    <header className="core-est__page-header"><div><h1>Infraestrutura</h1><p>Rotas de registro e histórico de alterações da plataforma.</p></div></header>
    <TabNav ariaLabel="Áreas de infraestrutura" items={[{label:'Contingência',href}]} activeHref={href} onNavigate={irParaCore}/>
    {simulacao && <InlineNotice>Prévia local: nenhuma alteração real. O histórico é simulado e será descartado ao sair da tela.</InlineNotice>}
    <section className="core-infra__panel" aria-label="Registro de pedidos">
      <SectionHeader aside={<StatusBadge tone={ativa?'warning':'neutral'}>{simulacao?(ativa?'Modo contingência':'Modo padrão'):'Controle indisponível'}</StatusBadge>}>Registro de pedidos</SectionHeader>
      <SeletorModoContingencia ativa={simulacao?ativa:null} disabled={!simulacao} onChange={abrir}/>
      {!simulacao && <p className="core-est__feedback">Controle real não habilitado. Esta tela não monitora a disponibilidade dos serviços.</p>}
      <div className="core-infra__actions">
        {import.meta.env.DEV && <Button variant="quiet" onClick={()=>irParaCore(simulacao?CORE_INFRAESTRUTURA:URL_PREVIA)}>{simulacao?'Sair da prévia':'Testar prévia'}</Button>}
      </div>
    </section>
    <section className="core-infra__panel" aria-label="Histórico de contingência">
      <SectionHeader aside={<span className="core-infra__section-caption">{simulacao?`${historico.length} registro(s) · prévia`:'Últimas alterações'}</span>}>Histórico de contingência</SectionHeader>
      {!simulacao ? <p className="core-est__feedback">O histórico real estará disponível quando o controle for habilitado.</p> : historico.length===0 ? <p className="core-est__feedback">Nenhum registro encontrado.</p> : <DataTable aria-label="Histórico simulado de contingência"><thead><tr><th>Data e hora</th><th>Ação</th><th>Motivo</th><th>Responsável</th></tr></thead><tbody>
        {historico.map((evento,i)=><tr key={`${evento.quando}-${i}`}><td>{dataHora.format(evento.quando)}</td><td><StatusBadge tone={evento.ativa?'warning':'neutral'}>{evento.ativa?'Ativação':'Encerramento'}</StatusBadge></td><td className="core-infra__reason">{evento.motivo}</td><td>Administrador (prévia)</td></tr>)}
      </tbody></DataTable>}
    </section>
    <Modal open={simulacao && acao!==null} title={acao?'Ativar contingência':'Encerrar contingência'} onRequestClose={fechar} footer={<><Button variant="secondary" onClick={fechar}>Cancelar</Button><Button disabled={!normalizarMotivo(motivo)} onClick={confirmar}>{acao?'Confirmar ativação':'Confirmar encerramento'}</Button></>}>
      <InlineNotice>{acao?'Os novos pedidos passariam a utilizar o Firebase only.':'Os novos pedidos voltariam a utilizar o Cloudflare Worker.'} Esta é uma simulação.</InlineNotice>
      <TextAreaField label={acao?'Motivo da ativação':'Motivo do encerramento'} required maxLength={MOTIVO_MAX} rows={3} placeholder={acao?'Ex.: Indisponibilidade do Worker':'Ex.: Serviço restabelecido'} value={motivo} onChange={e=>setMotivo(e.target.value)}/>
    </Modal>
  </div>;
}
