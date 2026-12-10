// Saída "para gráfica": prepara o PDF do miolo seguindo o PDF/X-4 (ISO 15930-7).
// - condição de impressão embutida (perfil ICC de papel não revestido, da ECI);
// - caixas de corte e de sangria em cada página;
// - o que estiver em RGB (imagens, texto que o autor coloriu) passa a ser lido como sRGB, por um perfil embutido;
// - identificação PDF/X-4 nos metadados (XMP), datas, "Trapped" e identificador do arquivo.
// O texto preto sai em cinza puro (só a tinta preta), o que é decidido em pdf.ts.
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, type PDFPage } from 'pdf-lib'
import naoRevestido from './perfis/PSO_Uncoated_ISO12647_eci.icc?url'
import revestido from './perfis/PSO_Coated_NPscreen_ISO12647_eci.icc?url'

/** A condição de impressão declarada no arquivo. O perfil é distribuído pela ECI (eci.org), sem alterações. */
export const CONDICOES = {
  /** miolo: papel offset ou pólen */
  naoRevestido: { id: 'FOGRA47', nome: 'PSO Uncoated ISO12647 (ECI)', descricao: 'Offset em papel não revestido (offset, pólen), ISO 12647-2:2004/Amd 1, FOGRA47L', url: naoRevestido },
  /** capa: cartão ou couché */
  revestido: { id: 'FOGRA43', nome: 'PSO Coated NPscreen ISO12647 (ECI)', descricao: 'Offset em papel revestido (couché, cartão), retícula não periódica, ISO 12647-2:2004/Amd 1, FOGRA43L', url: revestido },
}

const s15 = (v: number) => Math.round(v * 65536)
/** Um perfil sRGB mínimo (matriz e curva), montado aqui para não depender de arquivo de terceiros. */
function perfilSRGB(): Uint8Array {
  const txt = (s: string) => new TextEncoder().encode(s)
  const junta = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length } return o }
  const u32 = (...v: number[]) => { const o = new Uint8Array(v.length * 4), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return o }
  const xyz = (x: number, y: number, z: number) => junta(txt('XYZ '), u32(0, s15(x), s15(y), s15(z)))
  const nome = 'sRGB IEC61966-2.1'
  const desc = junta(txt('desc'), u32(0, nome.length + 1), txt(nome + '\0'), new Uint8Array(4 + 4 + 2 + 1 + 67))
  const cprt = junta(txt('text'), u32(0), txt('Dominio publico (CC0)\0'))
  // curva do sRGB em 1024 pontos de 16 bits
  const N = 1024, curva = new Uint8Array(12 + N * 2), dc = new DataView(curva.buffer)
  curva.set(txt('curv')); dc.setUint32(8, N)
  for (let i = 0; i < N; i++) { const v = i / (N - 1); dc.setUint16(12 + i * 2, Math.round(65535 * (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)))) }
  // primárias do sRGB adaptadas ao iluminante D50 (Bradford)
  const dados: [string, Uint8Array][] = [
    ['desc', desc], ['cprt', cprt], ['wtpt', xyz(0.9642, 1, 0.8249)],
    ['rXYZ', xyz(0.4360747, 0.2225045, 0.0139322)], ['gXYZ', xyz(0.3850649, 0.7168786, 0.0971045)], ['bXYZ', xyz(0.1430804, 0.0606169, 0.7141733)],
    ['rTRC', curva], ['gTRC', curva], ['bTRC', curva],
  ]
  const blocos: Uint8Array[] = [], onde = new Map<Uint8Array, number>()
  let pos = 128 + 4 + dados.length * 12
  const tabela: number[] = []
  for (const [sig, d] of dados) {
    if (!onde.has(d)) { onde.set(d, pos); const sobra = (4 - (d.length % 4)) % 4; blocos.push(d, new Uint8Array(sobra)); pos += d.length + sobra }
    const t = txt(sig); tabela.push((t[0] << 24) | (t[1] << 16) | (t[2] << 8) | t[3], onde.get(d)!, d.length)
  }
  const cab = new Uint8Array(128), h = new DataView(cab.buffer)
  h.setUint32(0, pos); h.setUint32(8, 0x02100000)
  cab.set(txt('mntrRGB XYZ '), 12)
  h.setUint16(24, 2026); h.setUint16(26, 1); h.setUint16(28, 1)
  cab.set(txt('acsp'), 36)
  h.setUint32(68, s15(0.9642)); h.setUint32(72, s15(1)); h.setUint32(76, s15(0.8249))
  return junta(cab, u32(dados.length), u32(...tabela), ...blocos)
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('')

/**
 * Completa o documento para o PDF/X-4. `corte` é a distância, em pontos, da borda da página até a linha de corte;
 * `sangria`, a distância da borda até onde a arte começa (zero quando a arte ocupa a página toda);
 * (a sangria); zero quando a página já está no tamanho final.
 */
export async function prepararPdfX(pdf: PDFDocument, paginas: PDFPage[], o: { titulo: string; autor?: string; corte: number; sangria?: number; condicao?: keyof typeof CONDICOES }) {
  const CONDICAO = CONDICOES[o.condicao ?? 'naoRevestido'], perfilUrl = CONDICAO.url, borda = o.sangria ?? 0
  const ctx = pdf.context
  const icc = new Uint8Array(await (await fetch(perfilUrl)).arrayBuffer())
  if (icc.length < 1000 || new TextDecoder().decode(icc.subarray(36, 40)) !== 'acsp') throw new Error('O perfil de impressão não pôde ser carregado. Verifique a internet e tente de novo.')

  // 1. condição de impressão
  const perfil = ctx.register(ctx.flateStream(icc, { N: 4 }))
  const intencao = ctx.register(ctx.obj({
    Type: 'OutputIntent', S: 'GTS_PDFX',
    OutputConditionIdentifier: PDFString.of(CONDICAO.id), OutputCondition: PDFString.of(CONDICAO.descricao),
    RegistryName: PDFString.of('http://www.color.org'), Info: PDFString.of(CONDICAO.nome),
    DestOutputProfile: perfil,
  }))
  pdf.catalog.set(PDFName.of('OutputIntents'), ctx.obj([intencao]))

  // 2. caixas de cada página e o RGB lido como sRGB
  const srgb = ctx.register(ctx.flateStream(perfilSRGB(), { N: 3, Alternate: 'DeviceRGB' }))
  const espacoRGB = ctx.register(ctx.obj([PDFName.of('ICCBased'), srgb]))
  for (const p of paginas) {
    const { width, height } = p.getSize()
    p.setBleedBox(borda, borda, width - borda * 2, height - borda * 2)
    p.setTrimBox(o.corte, o.corte, width - o.corte * 2, height - o.corte * 2)
    const rec = p.node.Resources()!
    let cs = rec.lookupMaybe(PDFName.of('ColorSpace'), PDFDict)
    if (!cs) { cs = ctx.obj({}); rec.set(PDFName.of('ColorSpace'), cs) }
    cs.set(PDFName.of('DefaultRGB'), espacoRGB)
  }

  // 3. informações do documento, iguais no dicionário e no XMP
  const agora = new Date(Math.floor(Date.now() / 1000) * 1000)
  const produtor = 'Entretramas (pdf-lib)'
  pdf.setTitle(o.titulo || 'Sem título')
  pdf.setProducer(produtor); pdf.setCreator('Entretramas')
  pdf.setCreationDate(agora); pdf.setModificationDate(agora)
  const info = ctx.lookup(ctx.trailerInfo.Info, PDFDict)
  info.set(PDFName.of('Trapped'), PDFName.of('False'))
  info.set(PDFName.of('GTS_PDFXVersion'), PDFString.of('PDF/X-4'))
  const iso = agora.toISOString().replace(/\.\d+Z$/, 'Z'), doc = 'uuid:' + crypto.randomUUID()
  const xmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:pdf="http://ns.adobe.com/pdf/1.3/" xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/" xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xml(o.titulo || 'Sem título')}</rdf:li></rdf:Alt></dc:title>${o.autor ? `
   <dc:creator><rdf:Seq><rdf:li>${xml(o.autor)}</rdf:li></rdf:Seq></dc:creator>` : ''}
   <xmp:CreatorTool>Entretramas</xmp:CreatorTool>
   <xmp:CreateDate>${iso}</xmp:CreateDate>
   <xmp:ModifyDate>${iso}</xmp:ModifyDate>
   <xmp:MetadataDate>${iso}</xmp:MetadataDate>
   <pdf:Producer>${xml(produtor)}</pdf:Producer>
   <pdf:Trapped>False</pdf:Trapped>
   <xmpMM:DocumentID>${doc}</xmpMM:DocumentID>
   <xmpMM:InstanceID>${doc}</xmpMM:InstanceID>
   <xmpMM:VersionID>1</xmpMM:VersionID>
   <xmpMM:RenditionClass>default</xmpMM:RenditionClass>
   <pdfxid:GTS_PDFXVersion>PDF/X-4</pdfxid:GTS_PDFXVersion>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`
  // os metadados ficam sem compressão, como o padrão pede
  pdf.catalog.set(PDFName.of('Metadata'), ctx.register(ctx.stream(new TextEncoder().encode(xmp), { Type: 'Metadata', Subtype: 'XML' })))

  // 4. identificador do arquivo
  const id = hex(16)
  ctx.trailerInfo.ID = ctx.obj([PDFHexString.of(id), PDFHexString.of(id)])
}
