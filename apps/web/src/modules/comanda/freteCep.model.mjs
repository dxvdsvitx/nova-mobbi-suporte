/** Portão de Atendimento: localizar CEP não equivale a localizar um frete.
 * O formulário manual é escolha explícita; uma região completa sempre passa
 * pelo servidor, inclusive quando o CEP público não identifica o bairro.
 */
export function estadoFreteCep({habilitado,cepResolvido,cepFalhou,manual,regiaoCompleta,estadoConsulta}){
 const semBairro=habilitado&&cepResolvido&&!regiaoCompleta&&!manual;
 const ausente=habilitado&&regiaoCompleta&&estadoConsulta==='ausente';
 const cadastrado=habilitado&&cepResolvido&&regiaoCompleta&&estadoConsulta==='cadastrado';
 return {
  semBairro,ausente,cadastrado,
  mostrarEndereco:habilitado?manual||cepResolvido&&cadastrado:cepResolvido||manual,
  mostrarAvulso:habilitado&&manual&&(ausente||!regiaoCompleta),
  oferecerManual:!manual&&(cepFalhou||semBairro||ausente),
  podeContinuar:!habilitado||cadastrado||manual&&ausente,
 };
}
