/** Capacidade de leitura restrita ao laboratório ou gestor do piloto. Nunca autoriza escrita.
 * O Worker normal não possui esta capacidade. A autorização real de documentos
 * pertence às Rules; este predicado não substitui as Rules. */
export const CONSULTAS_CONTINGENCIA=Object.freeze({
 'visao-geral':Object.freeze(['resumo']),
 car:Object.freeze(['opcoes','listar','consultar','pedidos-integrados']),
 'contas-a-pagar':Object.freeze(['listar','consultar','situacao-operacao']),
 'contas-e-movimentacoes':Object.freeze(['resumo','pagina']),
 conciliacao:Object.freeze(['listar']),
 cadastros:Object.freeze(['listar'])
});
export function leituraContingenciaLocal(tx,infra,modulo,acao){
 return ((tx?.carLaboratorio===true&&tx?.carPedidosLaboratorio===true)||(tx?.carPilotoTenant==='0MDFf7OZb2iDZSBPABP5'&&tx?.conciliacaoPilotoTenant===tx.carPilotoTenant&&tx?.visaoGeralPilotoTenant===tx.carPilotoTenant))&&tx?.contingenciaFinanceiraLeitura===true&&infra?.ativa===true&&Number.isSafeInteger(infra.versao)&&infra.versao>=2&&infra.versao===tx.versaoContingencia&&Object.hasOwn(CONSULTAS_CONTINGENCIA,modulo)&&CONSULTAS_CONTINGENCIA[modulo].includes(acao);
}
