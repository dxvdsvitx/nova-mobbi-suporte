import {permissaoConcedida} from '../usuarios/permissoes.model.mjs';

/** Etapa 3A: concessões declaradas, não autorização de I/O.
 * A origem deve ser o convite aceito, validado no servidor por ColaboradorShell.
 * Não usar estas concessões como autorização de backend nem liberar documentos
 * financeiros: a fila operacional e cada ação exigem homologação própria.
 */
export function permissoesPedidosConcedidas(permissoes){
  const tem=acao=>permissaoConcedida(permissoes,`pedidos.${acao}`);
  return {
    consultar:tem('consultar'),registrar:tem('registrar'),'frete-avulso':tem('frete-avulso'),valores:tem('valores'),
    aceitar:tem('aceitar'),finalizar:tem('finalizar'),cancelar:tem('cancelar'),imprimir:tem('imprimir'),cobrar:tem('cobrar')
  };
}
