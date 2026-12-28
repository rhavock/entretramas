// Escalas de intensidade e nuances, escritas pela oficina do Entretramas: nenhuma base aberta em português as traz.
// Cada linha vai do mais suave ao mais intenso. O número é o grau (1 a 5); a nuance é o que se lê ao lado da palavra.
// A escala só aparece para as palavras que estão nela: fora daqui, o painel não inventa intensidade.
import type { Classe } from './morfologia'

export interface Grau { p: string; n: number; nuance: string; g?: string }
export interface Escala { c: Classe; nome: string; graus: Grau[]; opostos: string[] }
const SUAVE = ['', 'Mais suave', 'Suave', 'Intensidade média', 'Maior intensidade', 'Intensidade extrema']

/** "receio:1:Mais suave" · sem nuance, vale a do grau · "~f" no fim da palavra é o gênero */
const e = (c: Classe, nome: string, graus: string, opostos = ''): Escala => ({
  c, nome, opostos: opostos.split(',').map(s => s.trim()).filter(Boolean),
  graus: graus.split(',').map(s => { const [p, n, nuance] = s.trim().split(':'), [w, g] = p.split('~'); return { p: w, n: Number(n), nuance: nuance || SUAVE[Number(n)], ...(g ? { g } : {}) } }),
})

export const ESCALAS: Escala[] = [
  e('n', 'medo', 'receio~m:1:Mais suave, apreensão~f:2:Antecipação do perigo, temor~m:3:Tom literário, medo~m:3, pavor~m:4, pânico~m:5:Perda de controle, terror~m:5', 'coragem~f, bravura~f, valentia~f, destemor~m, ousadia~f'),
  e('a', 'com medo', 'receoso:1, apreensivo:2:Antecipação do perigo, assustado:3, amedrontado:3:Medo que dura, apavorado:4, aterrorizado:5, petrificado:5:Medo que paralisa', 'corajoso, destemido, valente, sereno'),
  e('v', 'causar medo', 'inquietar:1, assustar:2, amedrontar:3, apavorar:4, aterrorizar:5', 'tranquilizar, acalmar, encorajar'),
  e('v', 'sentir medo', 'recear:1, temer:3:Tom literário', 'ousar, confiar, enfrentar'),
  e('n', 'raiva', 'aborrecimento~m:1, irritação~f:2, indignação~f:3:Diante da injustiça, raiva~f:3, ira~f:4:Tom literário, cólera~f:4:Tom literário, fúria~f:5', 'calma~f, serenidade~f, brandura~f'),
  e('a', 'com raiva', 'aborrecido:1, irritado:2, zangado:3, indignado:3:Diante da injustiça, irado:4:Tom literário, furioso:5, enfurecido:5', 'calmo, sereno, brando'),
  e('v', 'causar raiva', 'aborrecer:1, irritar:2, exasperar:4:Esgota a paciência, enfurecer:5', 'acalmar, apaziguar, serenar'),
  e('n', 'tristeza', 'melancolia~f:1:Suave e duradoura, desalento~m:2:Falta de ânimo, tristeza~f:3, mágoa~f:3:Causada por alguém, amargura~f:4, angústia~f:4:Aperto e aflição, desolação~f:5, desespero~m:5', 'alegria~f, contentamento~m, júbilo~m'),
  e('a', 'triste', 'tristonho:1, melancólico:2:Suave e duradouro, triste:3, abatido:3:Visível no corpo, amargurado:4, desolado:5, inconsolável:5', 'alegre, contente, radiante'),
  e('v', 'causar tristeza', 'entristecer:2, magoar:3:Causado por alguém, abater:3, desolar:5', 'alegrar, consolar, animar'),
  e('n', 'alegria', 'contentamento~m:2, alegria~f:3, entusiasmo~m:3:Com energia, júbilo~m:4:Tom literário, euforia~f:5, êxtase~m:5:Arrebatamento', 'tristeza~f, melancolia~f, desalento~m'),
  e('a', 'alegre', 'contente:2, alegre:3, feliz:3, radiante:4:Visível no rosto, exultante:5:Tom literário, eufórico:5', 'triste, melancólico, abatido'),
  e('n', 'amor', 'simpatia~f:1, afeição~f:2, carinho~m:2, ternura~f:3, amor~m:4, paixão~f:5, adoração~f:5:Devoção', 'ódio~m, desamor~m, indiferença~f, aversão~f'),
  e('v', 'amar', 'estimar:1, querer:3, amar:4, adorar:5, venerar:5:Devoção', 'odiar, detestar, desprezar'),
  e('n', 'ódio', 'antipatia~f:1, aversão~f:3, rancor~m:4:Guardado no tempo, ódio~m:5', 'amor~m, afeição~f, simpatia~f'),
  e('v', 'odiar', 'detestar:3, abominar:4:Tom literário, odiar:5', 'amar, adorar, estimar'),
  e('n', 'surpresa', 'surpresa~f:2, espanto~m:3, assombro~m:4:Tom literário, estupefação~f:5', 'indiferença~f, impassibilidade~f'),
  e('a', 'surpreso', 'surpreso:2, espantado:3, atônito:4:Sem palavras, estarrecido:5:Com horror, estupefato:5', 'indiferente, impassível'),
  e('n', 'cansaço', 'cansaço~m:2, fadiga~f:3, exaustão~f:5', 'vigor~m, disposição~f, energia~f'),
  e('a', 'cansado', 'cansado:2, fatigado:3, extenuado:4, exausto:5', 'descansado, disposto, revigorado'),
  e('n', 'dor', 'incômodo~m:1, dor~f:3, sofrimento~m:4:Dura no tempo, tormento~m:5, suplício~m:5:Tom literário', 'alívio~m, prazer~m, bem-estar~m'),
  e('a', 'frio', 'fresco:1, frio:3, gélido:4:Tom literário, gelado:4, glacial:5', 'quente, morno, cálido'),
  e('a', 'quente', 'morno:1, cálido:2:Tom literário, quente:3, ardente:4, escaldante:5, abrasador:5:Tom literário', 'frio, gelado, fresco'),
  e('a', 'escuro', 'penumbroso:1:Meia-luz, sombrio:3:Também de clima ou humor, escuro:3, tenebroso:5:Com ameaça', 'claro, luminoso, iluminado'),
  e('n', 'escuridão', 'penumbra~f:1:Meia-luz, sombra~f:2, escuridão~f:4, negrume~m:5:Tom literário, trevas~f:5:Tom literário', 'luz~f, claridade~f, clarão~m'),
  e('n', 'silêncio', 'sossego~m:1, quietude~f:2:Tom literário, silêncio~m:3, mudez~f:4', 'ruído~m, barulho~m, estrondo~m'),
  e('a', 'silencioso', 'quieto:2, calado:3:Quem não fala, silencioso:3, mudo:5', 'ruidoso, barulhento, estridente'),
  e('n', 'ruído', 'murmúrio~m:1, rumor~m:2:Tom literário, ruído~m:3, barulho~m:3, estrondo~m:5', 'silêncio~m, quietude~f'),
  e('v', 'falar', 'sussurrar:1:Voz baixa, murmurar:2:Voz baixa, falar:3, bradar:4:Tom literário, gritar:5, berrar:5', 'calar, silenciar, emudecer'),
  e('v', 'chorar', 'lacrimejar:1:Só os olhos, choramingar:2:Queixoso, chorar:3, soluçar:4:Com o corpo, prantear:5:Tom literário', 'rir, sorrir, gargalhar'),
  e('v', 'rir', 'sorrir:1:Sem som, rir:3, gargalhar:5', 'chorar, soluçar, prantear'),
  e('v', 'andar', 'vaguear:2:Sem destino, passear:2:Por prazer, andar:3, caminhar:3, marchar:4:Passo firme, correr:5', 'parar, estacar'),
  e('v', 'correr', 'apressar:2, correr:4, disparar:5:Partida súbita', 'parar, caminhar'),
  e('v', 'olhar', 'espiar:1:Às escondidas, vislumbrar:1:Mal se vê, olhar:2, observar:3:Com atenção, fitar:4:Olhar fixo, encarar:5:Com confronto', 'ignorar, desviar'),
  e('v', 'querer', 'querer:2, desejar:3, ansiar:4:Com aflição, almejar:4:Tom literário, cobiçar:5:Desejo que incomoda', 'rejeitar, recusar, desprezar'),
  e('n', 'desejo', 'vontade~f:2, desejo~m:3, anseio~m:4:Tom literário, ânsia~f:5:Com aflição, cobiça~f:5:Desejo que incomoda', 'aversão~f, repulsa~f, indiferença~f'),
  e('a', 'bonito', 'gracioso:2, bonito:3, belo:3:Tom literário, lindo:4, formoso:4:Tom literário, deslumbrante:5', 'feio, horrendo, disforme'),
  e('a', 'feio', 'desgracioso:1, feio:3, horrível:4, hediondo:5, horrendo:5:Tom literário', 'bonito, belo, lindo'),
  e('a', 'cruel', 'duro:2, ríspido:2:No trato, cruel:4, impiedoso:4, desumano:5, sanguinário:5:Com sangue', 'bondoso, piedoso, compassivo'),
  e('a', 'grande', 'amplo:2:De espaço, grande:3, vasto:4:De extensão, enorme:4, imenso:5, colossal:5', 'pequeno, minúsculo, diminuto'),
  e('a', 'pequeno', 'pequeno:3, reduzido:2, diminuto:4, minúsculo:5, ínfimo:5:Sem importância', 'grande, enorme, imenso'),
  e('a', 'velho', 'maduro:1, idoso:2:De pessoa, velho:3, antigo:3:De outro tempo, decrépito:5:Em ruína', 'novo, jovem, recente'),
  e('n', 'dúvida', 'hesitação~f:2:Antes de agir, dúvida~f:3, suspeita~f:3:Sobre alguém, desconfiança~f:4:Sobre alguém, descrença~f:5', 'certeza~f, convicção~f, confiança~f'),
  e('n', 'tristeza da ausência', 'lembrança~f:1, nostalgia~f:3:De um tempo, saudade~f:4:De alguém ou algo', 'esquecimento~m'),
]
