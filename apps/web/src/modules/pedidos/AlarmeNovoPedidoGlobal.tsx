import { useEffect, useRef } from 'react';
import { observarContadores3F } from './pedidosFila.service';
import { observarPreferenciasNotificacoes, preferenciasNotificacoesAtivas } from '../notificacoes/preferenciasNotificacoes.service';
import { preferenciasEfetivas, type PreferenciasNotificacoes } from '../notificacoes/preferenciasNotificacoes.model.mjs';
import { chavePreferenciasSom, normalizarPreferenciasSom } from './pedidosSom.model.mjs';
import { obterAlarmeNovoPedido } from './alarmeNovoPedido.mjs';

function lerConfigLocal(usuarioId: string, estabelecimentoId: string) {
  const chave = chavePreferenciasSom(usuarioId, estabelecimentoId);
  if (chave) try { return normalizarPreferenciasSom(JSON.parse(localStorage.getItem(chave) || 'null')); } catch { /* storage restrito */ }
  return normalizarPreferenciasSom(null);
}

/** Alarme de pedido novo independente da cadeia de notificações: assina os
 * contadores assim que o vínculo é conhecido e toca enquanto houver pendência.
 * Sobrevive a reload e a remontagens; o desbloqueio é instalado no boot. */
export function AlarmeNovoPedidoGlobal({ estabelecimentoId, usuarioId, aceite }: { estabelecimentoId: string; usuarioId: string; aceite: boolean }) {
  const ref = useRef({ pendentes: null as number | null, toques: null as string[] | null, config: null as ReturnType<typeof lerConfigLocal> | null, aceite });
  ref.current.aceite = aceite;
  const aplicar = () => {
    const e = ref.current;
    if (e.pendentes === null || e.toques === null || e.config === null) return;
    const permitido = e.aceite === true && e.toques.includes('novo') && e.config.novo.ativo;
    obterAlarmeNovoPedido().sincronizar({ pendentes: e.pendentes, permitido });
  };
  useEffect(() => {
    ref.current.config = lerConfigLocal(usuarioId, estabelecimentoId);
    const individual = preferenciasNotificacoesAtivas(estabelecimentoId);
    let vigente = true;
    let preferencias: PreferenciasNotificacoes | null | undefined = individual ? undefined : null;
    const atualizarToques = () => {
      if (!vigente) return;
      const configuradas = !individual || preferencias !== undefined;
      const efetivas = preferenciasEfetivas(configuradas, preferencias ?? null, { aceite: ref.current.aceite, atendimento: false });
      ref.current.toques = efetivas.toques;
      aplicar();
    };
    const pararPreferencias = individual
      ? observarPreferenciasNotificacoes(estabelecimentoId, usuarioId, v => { preferencias = v; atualizarToques(); })
      : () => {};
    const pararContadores = observarContadores3F(estabelecimentoId, r => {
      ref.current.pendentes = r ? r.totais.novo : null;
      aplicar();
    });
    atualizarToques();
    return () => { vigente = false; pararPreferencias(); pararContadores(); };
  }, [estabelecimentoId, usuarioId]);
  useEffect(() => { aplicar(); }, [aceite]);
  return null;
}