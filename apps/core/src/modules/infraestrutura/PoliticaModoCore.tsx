import { useRef, useState } from 'react';
import { Button, InlineNotice, Modal, SectionHeader, StatusBadge, TextAreaField } from '@mobbi/ui';
import { MOTIVO_MAX, normalizarMotivo } from './contingencia.model.mjs';
import type { PoliticaModo, ModoOperacional } from '@mobbi/fundacao/modo';
import { consultarPoliticaModo, gravarPoliticaModo } from './politica-modo.service';

const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const PROXIMO: Record<ModoOperacional, ModoOperacional> = { PADRAO: 'CONTINGENCIA', CONTINGENCIA: 'RECUPERANDO', RECUPERANDO: 'PADRAO' };
const ROTULO: Record<ModoOperacional, string> = { PADRAO: 'Modo padrão', CONTINGENCIA: 'Modo contingência', RECUPERANDO: 'Recuperando' };
const ACAO: Record<ModoOperacional, string> = { PADRAO: 'Ativar contingência', CONTINGENCIA: 'Iniciar recuperação', RECUPERANDO: 'Voltar ao padrão' };

function instante(p: PoliticaModo): number {
  const v = p.atualizadoEm as unknown;
  if (typeof v === 'number') return v;
  if (v && typeof (v as { toMillis?: () => number }).toMillis === 'function') return (v as { toMillis: () => number }).toMillis();
  return Date.now();
}

function novoEventoId(): string {
  const c = globalThis.crypto as { randomUUID?: () => string } | undefined;
  return c?.randomUUID ? c.randomUUID() : 'evt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

/** Fase 5: painel administrativo da política de modo da fundação. Sem consulta na montagem. */
export function PoliticaModoCore() {
  const [consultado, setConsultado] = useState(false);
  const [politica, setPolitica] = useState<PoliticaModo | null>(null);
  const [acao, setAcao] = useState<{ modo: ModoOperacional; versaoEsperada: number } | null>(null);
  const [motivo, setMotivo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tone: 'info' | 'danger' | 'success'; texto: string } | null>(null);
  const trava = useRef(false);

  async function ler() {
    const atual = await consultarPoliticaModo();
    setPolitica(atual);
    setConsultado(true);
  }

  async function atualizar() {
    if (trava.current) return;
    trava.current = true; setOcupado(true); setAviso(null);
    try { await ler(); }
    catch { setAviso({ tone: 'danger', texto: 'Não foi possível consultar a política de modo. Confira a conexão e as permissões e consulte novamente.' }); }
    finally { trava.current = false; setOcupado(false); }
  }

  function abrir() {
    if (trava.current || !consultado) return;
    setMotivo('');
    setAcao({ modo: politica ? PROXIMO[politica.modo] : 'PADRAO', versaoEsperada: politica?.versao ?? 0 });
  }

  async function confirmar() {
    const texto = normalizarMotivo(motivo);
    if (trava.current || !acao || !texto) return;
    trava.current = true; setOcupado(true); setAviso(null); let confirmado = false;
    try {
      await gravarPoliticaModo({ modo: acao.modo, versaoEsperada: acao.versaoEsperada, motivo: texto, eventoId: novoEventoId() });
      confirmado = true;
      setAcao(null); setMotivo('');
      await ler();
      setAviso({ tone: 'success', texto: 'Política de modo atualizada.' });
    } catch {
      setAcao(null); setMotivo('');
      setAviso({ tone: confirmado ? 'info' : 'danger', texto: confirmado ? 'Alteração registrada, mas a consulta posterior falhou. Consulte novamente.' : 'Não foi possível confirmar a alteração. Consulte novamente antes de repetir; a operação pode ter sido registrada.' });
    } finally { trava.current = false; setOcupado(false); }
  }

  const inicializar = acao?.versaoEsperada === 0;
  const titulo = inicializar ? 'Inicializar política de modo' : acao ? ACAO[politica?.modo ?? 'PADRAO'] : '';
  return <section className="core-infra__panel" aria-label="Política de modo">
    <SectionHeader aside={<div className="core-infra__heading-actions">
      <StatusBadge tone={politica?.modo === 'PADRAO' ? 'neutral' : politica ? 'warning' : 'neutral'}>{!consultado ? 'Não consultado' : !politica ? 'Não inicializado' : ROTULO[politica.modo]}</StatusBadge>
      <Button variant="quiet" disabled={ocupado || acao !== null} onClick={() => void atualizar()}>{ocupado ? 'Aguarde…' : 'Consultar política'}</Button>
    </div>}>Política de modo</SectionHeader>
    {aviso && <InlineNotice tone={aviso.tone}>{aviso.texto}</InlineNotice>}
    <dl className="core-infra__metadata">
      <div><dt>Versão consultada</dt><dd>{politica?.versao ?? '—'}</dd></div>
      <div><dt>Última alteração</dt><dd>{politica ? dataHora.format(instante(politica)) : '—'}</dd></div>
      <div><dt>Abrangência</dt><dd>Global</dd></div>
    </dl>
    {consultado && <div className="core-infra__actions">
      <Button variant="secondary" disabled={ocupado || acao !== null} onClick={abrir}>{politica ? ACAO[politica.modo] : 'Inicializar política'}</Button>
    </div>}
    <p className="core-infra__section-caption">A política define o transporte dos comandos da fundação: padrão usa o Worker; contingência usa o Firebase direto; recuperando não autoriza operação nova.</p>
    <Modal open={acao !== null} title={titulo} busy={ocupado} onRequestClose={() => { if (!trava.current) { setAcao(null); setMotivo(''); } }}
      footer={<><Button variant="secondary" disabled={ocupado} onClick={() => { setAcao(null); setMotivo(''); }}>Cancelar</Button>
        <Button loading={ocupado} loadingLabel="Salvando..." disabled={ocupado || !normalizarMotivo(motivo)} onClick={() => void confirmar()}>{inicializar ? 'Confirmar inicialização' : 'Confirmar'}</Button></>}>
      <InlineNotice>{inicializar ? 'Cria a política inicial em modo padrão (versão 1).' : acao?.modo === 'CONTINGENCIA' ? 'Seleciona o Firebase direto como transporte dos comandos.' : acao?.modo === 'RECUPERANDO' ? 'Suspende operações novas até a reconciliação.' : 'Volta ao Worker como transporte padrão.'} A alteração afeta todos os estabelecimentos.</InlineNotice>
      <TextAreaField label={inicializar ? 'Motivo da inicialização' : 'Motivo da alteração'} required disabled={ocupado} maxLength={MOTIVO_MAX} rows={3} value={motivo} onChange={e => setMotivo(e.target.value)} />
    </Modal>
  </section>;
}
