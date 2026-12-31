// Identidade visual homologada dos 13 tipos de notificação (fonte única).
// Ícones: SVGs oficiais do Lucide v0.469.0 (ISC), viewBox 24, stroke 2, round.
export const PALETA_NOTIFICACOES=Object.freeze({
 roxo:Object.freeze({fundo:'#ede3fc',cor:'#7135e4'}),
 amarelo:Object.freeze({fundo:'#fff3d6',cor:'#8a5a13'}),
 verde:Object.freeze({fundo:'#e7f6ed',cor:'#19724b'}),
 vermelho:Object.freeze({fundo:'#fce8e8',cor:'#b42332'})
});
export const ICONES_LUCIDE=Object.freeze({
 plus:Object.freeze([{tag:'path',d:'M5 12h14'},{tag:'path',d:'M12 5v14'}]),
 'clipboard-check':Object.freeze([{tag:'rect',width:8,height:4,x:8,y:2,rx:1,ry:1},{tag:'path',d:'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'},{tag:'path',d:'m9 14 2 2 4-4'}]),
 check:Object.freeze([{tag:'path',d:'M20 6 9 17l-5-5'}]),
 x:Object.freeze([{tag:'path',d:'M18 6 6 18'},{tag:'path',d:'m6 6 12 12'}]),
 wallet:Object.freeze([{tag:'path',d:'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1'},{tag:'path',d:'M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4'}]),
 'refresh-ccw':Object.freeze([{tag:'path',d:'M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'},{tag:'path',d:'M3 3v5h5'},{tag:'path',d:'M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16'},{tag:'path',d:'M16 16h5v5'}]),
 'calendar-x':Object.freeze([{tag:'path',d:'M8 2v4'},{tag:'path',d:'M16 2v4'},{tag:'rect',width:18,height:18,x:3,y:4,rx:2},{tag:'path',d:'M3 10h18'},{tag:'path',d:'m14 14-4 4'},{tag:'path',d:'m10 14 4 4'}]),
 'file-warning':Object.freeze([{tag:'path',d:'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'},{tag:'path',d:'M12 9v4'},{tag:'path',d:'M12 17h.01'}]),
 bike:Object.freeze([{tag:'circle',cx:18.5,cy:17.5,r:3.5},{tag:'circle',cx:5.5,cy:17.5,r:3.5},{tag:'circle',cx:15,cy:5,r:1},{tag:'path',d:'M12 17.5V14l-3-3 4-3 2 3h2'}]),
 hourglass:Object.freeze([{tag:'path',d:'M5 22h14'},{tag:'path',d:'M5 2h14'},{tag:'path',d:'M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22'},{tag:'path',d:'M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2'}]),
 timer:Object.freeze([{tag:'line',x1:10,x2:14,y1:2,y2:2},{tag:'line',x1:12,x2:15,y1:14,y2:11},{tag:'circle',cx:12,cy:14,r:8}]),
 'undo-2':Object.freeze([{tag:'path',d:'M9 14 4 9l5-5'},{tag:'path',d:'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'}])
});
export const VISUAL_NOTIFICACOES=Object.freeze({
 novo:Object.freeze({icone:'plus',cor:'roxo'}),
 confirmado:Object.freeze({icone:'clipboard-check',cor:'amarelo'}),
 finalizado:Object.freeze({icone:'check',cor:'verde'}),
 cancelado:Object.freeze({icone:'x',cor:'vermelho'}),
 recebimento_pendente:Object.freeze({icone:'wallet',cor:'amarelo'}),
 estorno_pendente:Object.freeze({icone:'refresh-ccw',cor:'amarelo'}),
 recebimento_vencido:Object.freeze({icone:'calendar-x',cor:'vermelho'}),
 pagamento_vencido:Object.freeze({icone:'calendar-x',cor:'vermelho'}),
 divergencia_financeira:Object.freeze({icone:'file-warning',cor:'amarelo'}),
 nova_corrida:Object.freeze({icone:'bike',cor:'roxo'}),
 corrida_sem_aceite:Object.freeze({icone:'hourglass',cor:'amarelo'}),
 corrida_atrasada:Object.freeze({icone:'timer',cor:'vermelho'}),
 corrida_devolvida:Object.freeze({icone:'undo-2',cor:'roxo'})
});
export function visualDoTipo(tipo){
 return typeof tipo==='string'&&Object.hasOwn(VISUAL_NOTIFICACOES,tipo)?VISUAL_NOTIFICACOES[tipo]:null;
}
export function paletaDoTipo(tipo){
 const v=visualDoTipo(tipo);
 return v?PALETA_NOTIFICACOES[v.cor]:null;
}