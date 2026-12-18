// O PDF do certificado de integridade: desenhado aqui, no navegador, com os dados que o serviço registrou.
// Não leva uma linha sequer do manuscrito — só a impressão digital da versão, para que o documento possa ser
// mostrado a terceiros sem revelar a obra (RN12).
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { qrCode } from './qr'
import { enderecoDeVerificacao, type Certificado } from './central'
import { RESPONSAVEL } from './Termos'

const A4 = { larg: 595.28, alt: 841.89 }
const TINTA = rgb(0.09, 0.11, 0.18), SUAVE = rgb(0.42, 0.44, 0.5), FIO = rgb(0.74, 0.69, 0.55), OURO = rgb(0.6, 0.47, 0.18)
/** as fontes embutidas do PDF escrevem em WinAnsi: o que não couber nela vira um equivalente sem acento */
const limpo = (s: string) => s.normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\u0000-\u00ff\u2013\u2014\u20ac]/g, '?')
const data = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** Escreve centrado e devolve a linha de base seguinte. */
function centrado(p: PDFPage, texto: string, y: number, f: PDFFont, tam: number, cor = TINTA, espaco = 0) {
  const t = limpo(texto)
  const larg = f.widthOfTextAtSize(t, tam) + espaco * Math.max(0, t.length - 1)
  if (!espaco) p.drawText(t, { x: (A4.larg - larg) / 2, y, size: tam, font: f, color: cor })
  else { let x = (A4.larg - larg) / 2; for (const c of t) { p.drawText(c, { x, y, size: tam, font: f, color: cor }); x += f.widthOfTextAtSize(c, tam) + espaco } }
  return y
}
/** Quebra um texto na largura pedida. */
function paragrafo(p: PDFPage, texto: string, x: number, y: number, larg: number, f: PDFFont, tam: number, cor = SUAVE, entrelinha = 1.5) {
  const linhas: string[] = []
  let atual = ''
  for (const palavra of limpo(texto).split(/\s+/)) {
    const tenta = atual ? atual + ' ' + palavra : palavra
    if (f.widthOfTextAtSize(tenta, tam) > larg && atual) { linhas.push(atual); atual = palavra } else atual = tenta
  }
  if (atual) linhas.push(atual)
  for (const l of linhas) { p.drawText(l, { x, y, size: tam, font: f, color: cor }); y -= tam * entrelinha }
  return y
}

/** Gera o PDF do certificado. Devolve os bytes, prontos para baixar. */
export async function pdfDoCertificado(c: Certificado): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const serif = await doc.embedFont(StandardFonts.TimesRoman)
  const negrito = await doc.embedFont(StandardFonts.TimesRomanBold)
  const italico = await doc.embedFont(StandardFonts.TimesRomanItalic)
  const mono = await doc.embedFont(StandardFonts.Courier)
  const p = doc.addPage([A4.larg, A4.alt])
  doc.setTitle(limpo(`Certificado de integridade ${c.codigo} - ${c.titulo}`))
  doc.setAuthor(limpo(RESPONSAVEL.nome))
  doc.setSubject('Certificacao de existencia e integridade de uma versao de manuscrito')

  // moldura dupla
  p.drawRectangle({ x: 28, y: 28, width: A4.larg - 56, height: A4.alt - 56, borderColor: FIO, borderWidth: 1.6 })
  p.drawRectangle({ x: 36, y: 36, width: A4.larg - 72, height: A4.alt - 72, borderColor: FIO, borderWidth: 0.5 })

  centrado(p, 'ENTRETRAMAS', A4.alt - 86, negrito, 13, OURO, 4.2)
  centrado(p, 'CERTIFICACAO DIGITAL', A4.alt - 104, serif, 7.5, SUAVE, 2.4)
  p.drawLine({ start: { x: 150, y: A4.alt - 120 }, end: { x: A4.larg - 150, y: A4.alt - 120 }, thickness: 0.6, color: FIO })

  centrado(p, 'Certificado de Integridade', A4.alt - 168, negrito, 27)
  centrado(p, 'do Manuscrito', A4.alt - 200, negrito, 27)
  centrado(p, c.autor || 'Autoria nao informada', A4.alt - 248, italico, 16, SUAVE)
  centrado(p, c.titulo, A4.alt - 286, negrito, 19, OURO)

  let y = paragrafo(p, 'Certificacao de existencia e integridade de uma versao do manuscrito acima, vinculada a conta do autor na plataforma Entretramas. O conteudo da obra nao foi enviado nem fica guardado neste certificado: o que o documento registra e a impressao digital criptografica da versao, de onde nao se recupera o texto.', 96, A4.alt - 326, A4.larg - 192, serif, 10)

  // ficha dos dados
  y -= 10
  const campos: [string, string][] = [
    ['Identificador', c.codigo],
    ['Versao certificada', c.versao],
    ['Manuscrito', `${c.capitulos} ${c.capitulos === 1 ? 'capitulo' : 'capitulos'} e ${c.palavras.toLocaleString('pt-BR')} palavras`],
    ['Criado na plataforma em', c.obraEm ? data(c.obraEm) : 'data nao registrada'],
    ['Certificado em', `${data(c.criadoEm)}, as ${hora(c.criadoEm)}`],
    ['Emissor', `${RESPONSAVEL.nome} - CNPJ ${RESPONSAVEL.cnpj}`],
  ]
  const esq = 96, rotuloLarg = 150
  p.drawLine({ start: { x: esq, y: y + 6 }, end: { x: A4.larg - esq, y: y + 6 }, thickness: 0.5, color: FIO })
  for (const [rotulo, valor] of campos) {
    p.drawText(limpo(rotulo), { x: esq, y, size: 9, font: serif, color: SUAVE })
    p.drawText(limpo(valor), { x: esq + rotuloLarg, y, size: 10, font: negrito, color: TINTA })
    y -= 19
  }
  p.drawLine({ start: { x: esq, y: y + 8 }, end: { x: A4.larg - esq, y: y + 8 }, thickness: 0.5, color: FIO })

  // impressão digital e assinatura, em duas linhas cada
  y -= 14
  const emDois = (rotulo: string, valor: string) => {
    p.drawText(limpo(rotulo), { x: esq, y, size: 8, font: serif, color: SUAVE })
    y -= 13
    for (let i = 0; i < valor.length; i += 32) { p.drawText(valor.slice(i, i + 32), { x: esq, y, size: 9, font: mono, color: TINTA }); y -= 12 }
    y -= 6
  }
  emDois('Impressao digital da versao (SHA-256)', c.hash)
  emDois('Assinatura do emissor (HMAC-SHA256 com a chave do servico)', c.selo)

  // QR Code e endereço da verificação pública
  const endereco = enderecoDeVerificacao(c.chave)
  const qr = qrCode(endereco)
  const baseQr = 96
  if (qr) {
    const lado = 104, modulo = lado / (qr.tam + 8), x0 = A4.larg - esq - lado, y0 = baseQr + 16
    p.drawRectangle({ x: x0, y: y0, width: lado, height: lado, color: rgb(1, 1, 1) })
    for (let i = 0; i < qr.tam; i++) for (let j = 0; j < qr.tam; j++) if (qr.matriz[i][j]) p.drawRectangle({ x: x0 + (j + 4) * modulo, y: y0 + lado - (i + 5) * modulo, width: modulo, height: modulo, color: TINTA })
  }
  let yv = baseQr + 104
  p.drawText(limpo('Verificacao publica'), { x: esq, y: yv, size: 8, font: serif, color: SUAVE })
  yv -= 14
  yv = paragrafo(p, `Confira este certificado em ${endereco} ou leia o codigo ao lado. A verificacao mostra apenas o que ja esta impresso aqui e nunca da acesso ao manuscrito.`, esq, yv, A4.larg - esq * 2 - 130, serif, 8.5, SUAVE, 1.45)
  p.drawText(limpo('Codigo de verificacao: ' + c.chave), { x: esq, y: yv - 2, size: 8.5, font: mono, color: TINTA })

  paragrafo(p, 'Este certificado nao substitui o registro oficial de direitos autorais nem comprova sozinho a autoria. Serve como evidencia complementar da existencia e da integridade de uma versao do manuscrito na data indicada. Cada nova certificacao gera um registro independente, e os certificados anteriores continuam valendo para as versoes a que se referem.', esq, 84, A4.larg - esq * 2, italico, 7.5, SUAVE, 1.45)

  return doc.save()
}
