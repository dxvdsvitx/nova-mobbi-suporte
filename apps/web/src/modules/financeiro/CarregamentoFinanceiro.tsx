import { MobbiAqua, MobbiSkeleton } from '@mobbi/ui';
/** Compatibilidade com chamadas existentes; consulta obrigatória preservada. */
export function CarregamentoFinanceiro({ compacto = false }: { compacto?: boolean }) {
 return compacto ? <MobbiSkeleton formato="detalhes"/> : <MobbiAqua/>;
}
