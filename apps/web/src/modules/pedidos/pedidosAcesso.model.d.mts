export type ConcessoesPedidos=Readonly<Record<'consultar'|'registrar'|'frete-avulso'|'valores'|'aceitar'|'finalizar'|'cancelar'|'imprimir'|'cobrar',boolean>>;
export function permissoesPedidosConcedidas(permissoes:readonly string[]|null):ConcessoesPedidos;
