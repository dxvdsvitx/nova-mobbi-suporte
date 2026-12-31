import { abrirCarLocal, carPersistidoAtivo } from '../financeiro/car-local.service';
import { listarPagar, contasPagarLocal } from '../financeiro/contas-pagar.service';
import { listarConciliacao, conciliacaoAtiva } from '../financeiro/conciliacao-financeira.service';
import { pendenciasVencidasCar, pendenciasVencidasCap, pendenciasDivergenciaCf, hojeFinanceiro } from './avisosAgrupados.model.mjs';

export type AcessoAgrupados = { responsavel: boolean; permissoes: string[] };
export type EstadoAgrupado = 'carregando' | 'disponivel' | 'indisponivel' | 'sem_autorizacao';
export type TipoAgrupado = 'recebimento_vencido' | 'pagamento_vencido' | 'divergencia_financeira';
export type ResultadoAgrupados = { pendencias: Partial<Record<TipoAgrupado, string[]>>; estados: Record<TipoAgrupado, EstadoAgrupado> };

export const TIPOS_AGRUPADOS: TipoAgrupado[] = ['recebimento_vencido', 'pagamento_vencido', 'divergencia_financeira'];

export function podeVerAgrupado(tipo: TipoAgrupado, acesso: AcessoAgrupados): boolean {
  if (acesso.responsavel === true) return true;
  const p = new Set(acesso.permissoes ?? []);
  if (tipo === 'recebimento_vencido') return p.has('financeiro.consultar');
  if (tipo === 'pagamento_vencido') return p.has('financeiro.pagar.consultar');
  if (tipo === 'divergencia_financeira') return p.has('financeiro.conciliacao.consultar');
  return false;
}

async function pendenciasCar(tenant: string, uid: string, hoje: string): Promise<string[]> {
  if (!carPersistidoAtivo(tenant)) throw Error('CAR indisponível.');
  const car = await abrirCarLocal(tenant, uid);
  const r = car.listar('pendentes', null, { todas: true } as never, {});
  return pendenciasVencidasCar(r.itens as unknown[], hoje);
}
async function pendenciasCap(tenant: string, uid: string, hoje: string): Promise<string[]> {
  if (!contasPagarLocal(tenant)) throw Error('Contas a pagar indisponível.');
  const r = await listarPagar(tenant, uid, { tipo: 'geral' });
  return pendenciasVencidasCap(r.registros as unknown[], hoje);
}
async function pendenciasCf(tenant: string, uid: string): Promise<string[]> {
  if (!conciliacaoAtiva(tenant)) throw Error('Conciliação indisponível.');
  const ids: string[] = [];
  for (let pagina = 0; pagina < 5; pagina++) {
    const r = await listarConciliacao(tenant, uid, { aba: 'movimentacoes', conta: '', inicio: '', fim: '', busca: '', estado: 'estornos' }, pagina);
    ids.push(...pendenciasDivergenciaCf(r.linhas as unknown[]));
    if (r.linhas.length < 10 || ids.length >= r.total) break;
  }
  return ids;
}

/** Reaproveita os serviços existentes de CAR, CAP e Conciliação (com cache e
 * permissões próprias). Sem polling: recalcula ao abrir, ao invalidar o cache
 * financeiro e no próximo dia local (vencimento). Retorna as pendências reais
 * para que a ciência seja reaplicada sem nova consulta. */
export async function carregarAgrupados(tenant: string, uid: string, acesso: AcessoAgrupados, tipos: TipoAgrupado[] = TIPOS_AGRUPADOS): Promise<ResultadoAgrupados> {
  const hoje = hojeFinanceiro();
  const estados = Object.fromEntries(TIPOS_AGRUPADOS.map(t => [t, 'carregando'])) as Record<TipoAgrupado, EstadoAgrupado>;
  const pendencias: Partial<Record<TipoAgrupado, string[]>> = {};
  const tarefas: Promise<void>[] = [];
  for (const tipo of TIPOS_AGRUPADOS) {
    if (!tipos.includes(tipo)) { estados[tipo] = 'sem_autorizacao'; continue; }
    if (!podeVerAgrupado(tipo, acesso)) { estados[tipo] = 'sem_autorizacao'; continue; }
    const tarefa = (async () => {
      try {
        if (tipo === 'recebimento_vencido') pendencias[tipo] = await pendenciasCar(tenant, uid, hoje);
        else if (tipo === 'pagamento_vencido') pendencias[tipo] = await pendenciasCap(tenant, uid, hoje);
        else pendencias[tipo] = await pendenciasCf(tenant, uid);
        estados[tipo] = 'disponivel';
      } catch { estados[tipo] = 'indisponivel'; }
    })();
    tarefas.push(tarefa);
  }
  await Promise.all(tarefas);
  return { pendencias, estados };
}