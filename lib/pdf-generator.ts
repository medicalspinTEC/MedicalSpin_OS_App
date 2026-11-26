"use client"

import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
import type { OrdemServico } from "./storage"

// =============================================================================
// PDF da Ordem de Serviço - layout A4 retrato (esquema_layout_A4.pdf)
// Medidas em mm. Margem lateral 15 mm. Fonte Archivo embutida.
// =============================================================================

interface jsPDFWithAutoTable extends jsPDF {
  lastAutoTable?: { finalY: number }
}

type RGB = [number, number, number]

const LOGO_URL = "/images/medicalspin-logo-pdf.png" // logo horizontal (recortado)
const MARCA_URL = "/images/medicalspin-marca.png" // espiral, usada como marca d'água
const FONT_REGULAR_URL = "/fonts/Archivo-Regular.ttf"
const FONT_BOLD_URL = "/fonts/Archivo-Bold.ttf"

const COLORS = {
  primary: [31, 119, 168] as RGB,
  dark: [27, 42, 65] as RGB,
  text: [30, 36, 45] as RGB,
  gray: [110, 118, 130] as RGB,
  line: [222, 226, 230] as RGB,
  rowLine: [232, 235, 239] as RGB,
  headBg: [238, 246, 251] as RGB,
  photoBg: [244, 245, 247] as RGB,
  white: [255, 255, 255] as RGB,
}

// Medidas do layout
const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 15
const CONTENT_W = PAGE_W - MARGIN * 2 // 180
const BAND_H = 3
const FOOTER_LINE_Y = 282
const CONTENT_BOTTOM = 276
const FIRST_TOP = 35 // início do conteúdo na pág. 1
const NEXT_TOP = 25 // início do conteúdo nas demais páginas
const TABLE_NEXT_TOP = 27
const LOGO_W = 67
const LOGO_W_SMALL = 42
const WATERMARK_W = 116
const WATERMARK_OPACITY = 0.085

// Fotos: 6 por página (2 x 3), 87 x 63 mm
const PHOTO_W = 87
const PHOTO_H = 63
const PHOTO_GAP_X = 6
const PHOTO_PITCH_Y = 75
const PHOTO_FIRST_TOP = 36.5 // 1ª página do anexo (tem título)
const PHOTO_NEXT_TOP = 29.5
const PHOTOS_PER_PAGE = 6

// Rodapé padrão (pode ser sobrescrito via opções quando vier das Configurações)
export interface ContatoRodape {
  empresa?: string
  telefone?: string
  email?: string
  site?: string
}

export interface OpcoesPdfOS {
  /** Contato exibido no rodapé (Configurações do admin). */
  contato?: ContatoRodape
  /** Rubrica PNG do engenheiro (data URL ou URL), desenhada sobre a linha de assinatura. */
  rubricaEngenheiro?: string | null
}

const CONTATO_PADRAO: Required<ContatoRodape> = {
  empresa: "Medical Spin",
  telefone: "(51) 9 3181-1899",
  email: "suporte@medicalspin.com.br",
  site: "medicalspin.com.br",
}

// ---------------------------------------------------------------------------
// Carregamento de recursos
// ---------------------------------------------------------------------------

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(reader.result as string)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })
}

async function fetchAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return await blobToDataUrl(await res.blob())
  } catch {
    return null
  }
}

let fontCache: { regular: string; bold: string } | null = null

async function loadFonts(): Promise<{ regular: string; bold: string } | null> {
  if (fontCache) return fontCache
  try {
    const [r, b] = await Promise.all([fetch(FONT_REGULAR_URL), fetch(FONT_BOLD_URL)])
    if (!r.ok || !b.ok) return null
    const toB64 = async (res: Response) => {
      const buf = new Uint8Array(await res.arrayBuffer())
      let bin = ""
      const chunk = 0x8000
      for (let i = 0; i < buf.length; i += chunk) {
        bin += String.fromCharCode(...buf.subarray(i, i + chunk))
      }
      return btoa(bin)
    }
    fontCache = { regular: await toB64(r), bold: await toB64(b) }
    return fontCache
  } catch {
    return null
  }
}

interface ImagemPronta {
  data: string // data URL JPEG
  w: number
  h: number
}

/**
 * Converte a imagem para JPEG (HEIC/PNG/JPG), corrige a orientação (EXIF),
 * limita a 1600 px no maior lado e qualidade 78.
 */
async function prepararImagem(src: string, maxSide = 1600, quality = 0.78): Promise<ImagemPronta | null> {
  try {
    let url = src
    let revoke: string | null = null

    const isHeic = /^data:image\/hei[cf]/i.test(src) || /\.hei[cf](\?|$)/i.test(src)
    if (isHeic || src.startsWith("http") || src.startsWith("/") || src.startsWith("blob:")) {
      const res = await fetch(src)
      let blob = await res.blob()
      if (isHeic || /hei[cf]/i.test(blob.type)) {
        const heic2any = (await import("heic2any")).default
        const converted = await heic2any({ blob, toType: "image/jpeg", quality: 0.9 })
        blob = Array.isArray(converted) ? converted[0] : converted
      }
      url = URL.createObjectURL(blob)
      revoke = url
    } else if (isHeic) {
      return null
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error("img"))
      im.src = url
    })

    const nw = img.naturalWidth
    const nh = img.naturalHeight
    const scale = Math.min(1, maxSide / Math.max(nw, nh))
    const w = Math.max(1, Math.round(nw * scale))
    const h = Math.max(1, Math.round(nh * scale))

    const canvas = document.createElement("canvas")
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext("2d")
    if (!ctx) return null
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, w, h)
    // drawImage respeita a orientação EXIF nos navegadores atuais
    ctx.drawImage(img, 0, 0, w, h)
    const data = canvas.toDataURL("image/jpeg", quality)
    if (revoke) URL.revokeObjectURL(revoke)
    return { data, w, h }
  } catch {
    return null
  }
}

async function carregarPng(url: string): Promise<{ data: string; w: number; h: number } | null> {
  const data = await fetchAsDataUrl(url)
  if (!data) return null
  try {
    const dims = await new Promise<{ w: number; h: number }>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve({ w: im.naturalWidth, h: im.naturalHeight })
      im.onerror = () => reject(new Error("img"))
      im.src = data
    })
    return { data, ...dims }
  } catch {
    return null
  }
}

/** Remove a margem transparente do PNG, para o traço encostar na linha de assinatura. */
async function recortarTransparencia(
  img: { data: string; w: number; h: number } | null,
): Promise<{ data: string; w: number; h: number } | null> {
  if (!img) return null
  try {
    const el = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error("img"))
      im.src = img.data
    })
    const canvas = document.createElement("canvas")
    canvas.width = img.w
    canvas.height = img.h
    const ctx = canvas.getContext("2d")
    if (!ctx) return img
    ctx.drawImage(el, 0, 0, img.w, img.h)
    const { data } = ctx.getImageData(0, 0, img.w, img.h)

    let minX = img.w, minY = img.h, maxX = -1, maxY = -1
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < img.w; x++) {
        if (data[(y * img.w + x) * 4 + 3] > 12) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < 0) return img // imagem totalmente transparente

    const w = maxX - minX + 1
    const h = maxY - minY + 1
    const out = document.createElement("canvas")
    out.width = w
    out.height = h
    const octx = out.getContext("2d")
    if (!octx) return img
    octx.drawImage(canvas, minX, minY, w, h, 0, 0, w, h)
    return { data: out.toDataURL("image/png"), w, h }
  } catch {
    return img
  }
}

// ---------------------------------------------------------------------------
// Formatação
// ---------------------------------------------------------------------------

function formatarData(valor?: string | Date | null): string {
  if (!valor) return ""
  if (typeof valor === "string") {
    const m = valor.match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (m) return `${m[3]}/${m[2]}/${m[1]}` // evita deslocamento de fuso
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(valor)) return valor
  }
  const d = new Date(valor)
  if (isNaN(d.getTime())) return String(valor)
  return d.toLocaleDateString("pt-BR")
}

function formatarHoras(horas: number): string {
  const totalMin = Math.round((Number(horas) || 0) * 60)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return `${h}h${String(m).padStart(2, "0")}`
}

function valor(v: any): string {
  const s = typeof v === "string" ? v.trim() : v == null ? "" : String(v)
  return s || "N/A"
}

/** Quebra a descrição dos serviços em grupos por data, com marcadores. */
function agruparServicos(texto: string): { data: string | null; itens: string[] }[] {
  const grupos: { data: string | null; itens: string[] }[] = []
  let atual: { data: string | null; itens: string[] } | null = null
  const reData = /^\s*(\d{2}\/\d{2}\/\d{4})\s*:?\s*$/

  for (const bruta of (texto || "").split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha) continue
    const m = linha.match(reData)
    if (m) {
      atual = { data: m[1], itens: [] }
      grupos.push(atual)
      continue
    }
    if (!atual) {
      atual = { data: null, itens: [] }
      grupos.push(atual)
    }
    atual.itens.push(linha.replace(/^[-•*–]\s*/, ""))
  }
  return grupos
}

// ---------------------------------------------------------------------------
// Gerador
// ---------------------------------------------------------------------------

export async function gerarPdfOS(os: OrdemServico, opcoes: OpcoesPdfOS = {}): Promise<Blob> {
  const contato = { ...CONTATO_PADRAO, ...(opcoes.contato || {}) }

  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true }) as jsPDFWithAutoTable

  // ---- Fonte Archivo (com fallback para Helvetica) ----
  const fonts = await loadFonts()
  let FONT = "helvetica"
  if (fonts) {
    try {
      doc.addFileToVFS("Archivo-Regular.ttf", fonts.regular)
      doc.addFont("Archivo-Regular.ttf", "Archivo", "normal")
      doc.addFileToVFS("Archivo-Bold.ttf", fonts.bold)
      doc.addFont("Archivo-Bold.ttf", "Archivo", "bold")
      FONT = "Archivo"
    } catch {
      FONT = "helvetica"
    }
  }
  const setF = (style: "normal" | "bold", size: number, color: RGB) => {
    doc.setFont(FONT, style)
    doc.setFontSize(size)
    doc.setTextColor(color[0], color[1], color[2])
  }

  // ---- Recursos ----
  const [logo, marca] = await Promise.all([carregarPng(LOGO_URL), carregarPng(MARCA_URL)])

  const fonteRubrica = opcoes.rubricaEngenheiro ?? os.assinaturaEngenheiro
  const rubrica = fonteRubrica ? await recortarTransparencia(await carregarPng(fonteRubrica)) : null

  const fontesFotos: string[] = []
  if (os.midias?.arquivos && Array.isArray(os.midias.arquivos)) {
    for (const a of os.midias.arquivos) if (typeof a === "string" && a) fontesFotos.push(a)
  }
  const fin: any = os.finalizacao
  if (fin?.imagens && Array.isArray(fin.imagens)) {
    for (const a of fin.imagens) if (typeof a === "string" && a) fontesFotos.push(a)
  }
  const fotos = (await Promise.all(fontesFotos.map((s) => prepararImagem(s)))).filter(
    (f): f is ImagemPronta => f !== null,
  )

  // ---- Dados de cabeçalho ----
  const dataEmissao = formatarData(os.finalizedAt) || new Date().toLocaleDateString("pt-BR")
  const nomeClienteCurto =
    os.cliente?.nomeFantasia || os.empresa?.nomeFantasia || os.cliente?.razaoSocial || os.empresa?.razaoSocial || ""
  const codigoOS = os.nome || os.numero || "OS"

  // ---- Decoração de página (faixa, marca d'água, cabeçalho) ----
  const decorated = new Set<number>()

  const decorarPagina = (pageNumber: number) => {
    if (decorated.has(pageNumber)) return
    decorated.add(pageNumber)
    const first = pageNumber === 1

    // Marca d'água (por baixo do conteúdo)
    if (marca) {
      try {
        const h = (WATERMARK_W * marca.h) / marca.w
        doc.saveGraphicsState()
        doc.setGState(new (doc as any).GState({ opacity: WATERMARK_OPACITY }))
        doc.addImage(marca.data, "PNG", (PAGE_W - WATERMARK_W) / 2, (PAGE_H - h) / 2, WATERMARK_W, h)
        doc.restoreGraphicsState()
      } catch {
        /* ignora */
      }
    }

    // Faixa azul do topo (decorativa)
    doc.setFillColor(...COLORS.primary)
    doc.rect(0, 0, PAGE_W, BAND_H, "F")

    if (first) {
      if (logo) {
        const h = (LOGO_W * logo.h) / logo.w
        try {
          doc.addImage(logo.data, "PNG", MARGIN, 10, LOGO_W, h)
        } catch {
          /* ignora */
        }
      } else {
        setF("bold", 16, COLORS.primary)
        doc.text("MedicalSpin", MARGIN, 18)
      }
      setF("bold", 20, COLORS.dark)
      doc.text("Ordem de Serviço", PAGE_W - MARGIN, 17.5, { align: "right" })
      setF("normal", 8, COLORS.gray)
      doc.text(`Emitida em ${dataEmissao}`, PAGE_W - MARGIN, 23, { align: "right" })
      setF("normal", 6.5, COLORS.gray)
      doc.text(String(codigoOS), PAGE_W - MARGIN, 27.5, { align: "right" })
      doc.setDrawColor(...COLORS.line)
      doc.setLineWidth(0.25)
      doc.line(MARGIN, 32, PAGE_W - MARGIN, 32)
    } else {
      if (logo) {
        const h = (LOGO_W_SMALL * logo.h) / logo.w
        try {
          doc.addImage(logo.data, "PNG", MARGIN, 8.5, LOGO_W_SMALL, h)
        } catch {
          /* ignora */
        }
      } else {
        setF("bold", 11, COLORS.primary)
        doc.text("MedicalSpin", MARGIN, 14)
      }
      setF("normal", 7.5, COLORS.gray)
      const partes = ["Ordem de Serviço", nomeClienteCurto, dataEmissao].filter(Boolean)
      doc.text(partes.join("  |  "), PAGE_W - MARGIN, 14, { align: "right" })
      doc.setDrawColor(...COLORS.line)
      doc.setLineWidth(0.25)
      doc.line(MARGIN, 22, PAGE_W - MARGIN, 22)
    }
  }

  decorarPagina(1)

  let y = FIRST_TOP

  const novaPagina = (): number => {
    doc.addPage()
    decorarPagina(doc.getNumberOfPages())
    return NEXT_TOP
  }

  /** Garante `altura` mm livres; senão abre nova página. */
  const garantir = (altura: number): void => {
    if (y + altura > CONTENT_BOTTOM) y = novaPagina()
  }

  // ---- Componentes ----
  const TITLE_H = 9

  /** Título de seção; nunca fica sozinho no fim da página (`minConteudo` mm acompanham). */
  const tituloSecao = (texto: string, minConteudo = 12): void => {
    garantir(TITLE_H + minConteudo)
    setF("bold", 9, COLORS.primary)
    doc.text(texto, MARGIN, y + 4)
    doc.setDrawColor(...COLORS.primary)
    doc.setLineWidth(0.4)
    doc.line(MARGIN, y + 6, MARGIN + CONTENT_W, y + 6)
    y += TITLE_H
  }

  const LINE_H = 4.3

  /** Campo rótulo + valor na mesma linha. Retorna a altura usada. */
  const campoComRotulo = (
    rotulo: string,
    texto: string,
    x: number,
    yy: number,
    larguraRotulo: number,
    larguraTotal: number,
  ): number => {
    setF("normal", 9, COLORS.text)
    const linhas = doc.splitTextToSize(texto, larguraTotal - larguraRotulo) as string[]
    setF("normal", 7.5, COLORS.gray)
    doc.text(rotulo, x, yy)
    setF("normal", 9, COLORS.text)
    doc.text(linhas, x + larguraRotulo, yy)
    return linhas.length * LINE_H + 1.6
  }

  const medirCampo = (texto: string, larguraRotulo: number, larguraTotal: number): number => {
    setF("normal", 9, COLORS.text)
    const linhas = doc.splitTextToSize(texto, larguraTotal - larguraRotulo) as string[]
    return linhas.length * LINE_H + 1.6
  }

  // Tabelas: mede a altura numa folha de rascunho para decidir se cabe sem dividir
  const medirTabela = (opts: any): number => {
    const tmp = new jsPDF({ unit: "mm", format: "a4" }) as jsPDFWithAutoTable
    if (FONT === "Archivo" && fonts) {
      tmp.addFileToVFS("Archivo-Regular.ttf", fonts.regular)
      tmp.addFont("Archivo-Regular.ttf", "Archivo", "normal")
      tmp.addFileToVFS("Archivo-Bold.ttf", fonts.bold)
      tmp.addFont("Archivo-Bold.ttf", "Archivo", "bold")
    }
    autoTable(tmp, { ...opts, startY: 0, margin: { left: MARGIN, right: MARGIN, top: 0, bottom: 0 } })
    return tmp.getNumberOfPages() > 1 ? 9999 : tmp.lastAutoTable?.finalY || 0
  }

  const estiloTabela = (colunas: Record<number, any>, extra: any = {}) => ({
    theme: "plain" as const,
    styles: {
      font: FONT,
      fontSize: 8.5,
      textColor: COLORS.text,
      cellPadding: { top: 2.0, bottom: 2.0, left: 2.5, right: 2.5 },
      overflow: "linebreak" as const,
      valign: "middle" as const,
    },
    headStyles: {
      fillColor: COLORS.headBg,
      textColor: COLORS.gray,
      fontStyle: "bold" as const,
      fontSize: 6.8,
      cellPadding: { top: 2.6, bottom: 2.6, left: 2.5, right: 2.5 },
    },
    columnStyles: colunas,
    showHead: "everyPage" as const,
    rowPageBreak: "avoid" as const,
    tableWidth: CONTENT_W,
    ...extra,
  })

  const desenharTabela = (opts: any) => {
    autoTable(doc, {
      ...opts,
      startY: y,
      margin: { left: MARGIN, right: MARGIN, top: TABLE_NEXT_TOP, bottom: FOOTER_LINE_Y - CONTENT_BOTTOM + 15 },
      willDrawPage: () => {
        decorarPagina(doc.getCurrentPageInfo().pageNumber)
      },
      didDrawCell: (data: any) => {
        if (data.section === "body") {
          const isTotal = data.row.raw?.__total
          doc.setDrawColor(...(isTotal ? COLORS.primary : COLORS.rowLine))
          doc.setLineWidth(isTotal ? 0.35 : 0.2)
          const yy = isTotal ? data.cell.y : data.cell.y + data.cell.height
          doc.line(data.cell.x, yy, data.cell.x + data.cell.width, yy)
        }
      },
    })
    y = (doc.lastAutoTable?.finalY ?? y) + 1
  }

  const textoOuNA = (t: string) => valor(t)

  // ===================== 1 CLIENTE | 2 EQUIPAMENTO =====================
  {
    const colW = (CONTENT_W - 8) / 2 // 86
    const xEsq = MARGIN
    const xDir = MARGIN + colW + 8

    const razao = valor(os.cliente?.razaoSocial || os.empresa?.razaoSocial || os.empresa?.nomeFantasia)
    const fantasia = valor(os.cliente?.nomeFantasia || os.empresa?.nomeFantasia)
    const cnpj = valor(os.cliente?.cnpj || os.empresa?.cnpj)
    const cidadeUf = [os.empresa?.cidade || os.cliente?.cidade, os.empresa?.uf || os.cliente?.uf]
      .filter(Boolean)
      .join(" / ")
    const responsavel = valor(os.empresa?.responsavel || os.cliente?.responsavel)

    const clienteCampos: [string, string][] = [
      ["Razão social", razao],
      ["Nome fantasia", fantasia],
      ["CNPJ", cnpj],
      ["Cidade / UF", valor(cidadeUf)],
      ["Responsável", responsavel],
    ]
    const equipCampos: [string, string][] = [
      ["Tipo", valor(os.equipamento?.tipo)],
      ["Fabricante", valor(os.equipamento?.fabricante)],
      ["Modelo", valor(os.equipamento?.modelo)],
      ["Nº de série", valor(os.equipamento?.numeroSerie)],
    ]

    const LR = 24
    const alturaEsq = clienteCampos.reduce((s, [, v]) => s + medirCampo(v, LR, colW), 0)
    const alturaDir = equipCampos.reduce((s, [, v]) => s + medirCampo(v, LR, colW), 0)

    garantir(TITLE_H + Math.max(alturaEsq, alturaDir))

    // Títulos lado a lado
    setF("bold", 9, COLORS.primary)
    doc.text("1  CLIENTE", xEsq, y + 4)
    doc.text("2  EQUIPAMENTO", xDir, y + 4)
    doc.setDrawColor(...COLORS.primary)
    doc.setLineWidth(0.4)
    doc.line(xEsq, y + 6, xEsq + colW, y + 6)
    doc.line(xDir, y + 6, xDir + colW, y + 6)
    y += TITLE_H + 2.5

    let ye = y
    for (const [r, v] of clienteCampos) ye += campoComRotulo(r, v, xEsq, ye, LR, colW)
    let yd = y
    for (const [r, v] of equipCampos) yd += campoComRotulo(r, v, xDir, yd, LR, colW)
    y = Math.max(ye, yd) + 3
  }

  // Linhas "rótulo | valor" em largura total (seções 3, 4, 7, 8)
  const LABEL_W = 34
  const linhasRotulo = (itens: [string, string][]) => {
    for (const [r, v] of itens) {
      const h = medirCampo(v, LABEL_W, CONTENT_W)
      garantir(h)
      y += campoComRotulo(r, v, MARGIN, y + 3.2, LABEL_W, CONTENT_W)
    }
  }

  // ===================== 3 MOTIVO E EVENTOS =====================
  tituloSecao("3  MOTIVO E EVENTOS", 14)
  y += 1.5
  linhasRotulo([
    ["Motivação do serviço", textoOuNA(os.motivo?.motivacaoServico || (os.motivo as any)?.motivoServico)],
    ["Eventos relevantes", textoOuNA(os.motivo?.eventosRelevantes)],
  ])
  y += 3

  // ===================== 4 INTERVENÇÃO =====================
  tituloSecao("4  INTERVENÇÃO", 24)
  y += 1.5
  linhasRotulo([["Tipo de intervenção", textoOuNA(os.intervencao?.tipo)]])
  y += 2

  {
    const desc = os.intervencao?.descricaoServicos || (os.intervencao as any)?.descricao || ""
    garantir(14)
    setF("normal", 7.5, COLORS.gray)
    doc.text("Descrição dos serviços", MARGIN, y + 3)
    y += 6

    const grupos = agruparServicos(desc)
    if (grupos.length === 0) {
      setF("normal", 9, COLORS.text)
      doc.text("N/A", MARGIN + 2, y + 3)
      y += 7
    }

    const BULLET_X = MARGIN + 1.8
    const TEXT_X = MARGIN + 5
    const TEXT_W = CONTENT_W - 5

    for (const g of grupos) {
      // data + primeiro item ficam juntos
      if (g.data) {
        setF("normal", 8.5, COLORS.text)
        const primeira = g.itens[0] ? (doc.splitTextToSize(g.itens[0], TEXT_W) as string[]).length : 1
        garantir(7 + primeira * LINE_H)
        setF("bold", 7.8, COLORS.dark)
        doc.text(g.data, MARGIN, y + 3)
        const w = doc.getTextWidth(g.data)
        doc.setDrawColor(...COLORS.line)
        doc.setLineWidth(0.25)
        doc.line(MARGIN + w + 3, y + 2.4, MARGIN + CONTENT_W, y + 2.4)
        y += 6
      }
      for (const item of g.itens) {
        setF("normal", 9, COLORS.text)
        const linhas = doc.splitTextToSize(item, TEXT_W) as string[]
        garantir(linhas.length * LINE_H + 1.8)
        doc.setFillColor(...COLORS.primary)
        doc.circle(BULLET_X, y + 2.5, 0.6, "F")
        setF("normal", 9, COLORS.text)
        doc.text(linhas, TEXT_X, y + 3.3)
        y += linhas.length * LINE_H + 1.8
      }
      y += 2.5
    }
  }
  y += 1

  // ===================== 5 PEÇAS UTILIZADAS =====================
  {
    tituloSecao("5  PEÇAS UTILIZADAS", 25)
    y += 2
    const pecas = os.pecas || []
    if (pecas.length === 0) {
      garantir(8)
      setF("normal", 9, COLORS.gray)
      doc.text("N/A", MARGIN + 2, y + 3)
      y += 9
    } else {
      const opts = {
        ...estiloTabela({
          0: { cellWidth: 62 },
          1: { cellWidth: 12, halign: "right" },
          2: { cellWidth: 24 },
          3: { cellWidth: 30 },
          4: { cellWidth: "auto" },
        }),
        head: [["DESCRIÇÃO", "QTD", "TIPO", "EM POSSE DE", "OBSERVAÇÕES"]],
        body: pecas.map((p: any) => [
          p.nome || p.descricao || "N/A",
          String(p.quantidade || 1),
          p.tipo === "removida" ? "Removida" : p.tipo === "inclusa" || p.tipo === "instalada" ? "Instalada" : "N/A",
          p.categoria === "cliente" ? "Cliente" : p.categoria === "medical-spin" ? "Medical Spin" : "N/A",
          p.observacoes || "N/A",
        ]),
      }
      const h = medirTabela(opts)
      garantir(h + 2) // tabela curta não se divide; longa repete o cabeçalho
      desenharTabela(opts)
    }
  }

  // ===================== 6 MÃO DE OBRA =====================
  {
    tituloSecao("6  MÃO DE OBRA", 25)
    y += 2
    const mo = os.maoDeObra || []
    if (mo.length === 0) {
      garantir(8)
      setF("normal", 9, COLORS.gray)
      doc.text("N/A", MARGIN + 2, y + 3)
      y += 9
    } else {
      const totalHoras = mo.reduce((s: number, m: any) => s + (Number(m.horas) || 0), 0)
      const body: any[] = mo.map((m: any) => [
        formatarData(m.data) || "N/A",
        formatarHoras(m.horas),
        m.descricao || m.trabalhoRealizado || "N/A",
      ])
      const total: any = [
        { content: "TOTAL", styles: { fontStyle: "bold", fontSize: 8.5 } },
        { content: formatarHoras(totalHoras), styles: { fontStyle: "bold", fontSize: 8.5, halign: "right" } },
        "",
      ]
      total.__total = true
      body.push(total)

      const opts = {
        ...estiloTabela({
          0: { cellWidth: 24 },
          1: { cellWidth: 16, halign: "right" },
          2: { cellWidth: "auto" },
        }),
        head: [["DATA", "HORAS", "DESCRIÇÃO DO TRABALHO"]],
        body,
        headStyles: {
          fillColor: COLORS.headBg,
          textColor: COLORS.gray,
          fontStyle: "bold" as const,
          fontSize: 6.8,
          cellPadding: { top: 2.6, bottom: 2.6, left: 2.5, right: 2.5 },
        },
        didParseCell: (data: any) => {
          if (data.section === "head" && data.column.index === 1) data.cell.styles.halign = "right"
        },
      }
      const h = medirTabela(opts)
      garantir(h + 2)
      desenharTabela(opts)
    }
  }

  // ===================== 7 PENDÊNCIAS =====================
  tituloSecao("7  PENDÊNCIAS", 16)
  y += 1.5
  linhasRotulo([
    ["Medical Spin", textoOuNA(os.pendencias?.medicalSpin || (os.pendencias as any)?.empresa)],
    ["Cliente", textoOuNA(os.pendencias?.cliente)],
  ])
  y += 3

  // ===================== 8 ESTADO DO EQUIPAMENTO =====================
  tituloSecao("8  ESTADO DO EQUIPAMENTO", 16)
  y += 1.5
  linhasRotulo([
    ["Antes da intervenção", textoOuNA(os.estadoEquipamento?.estadoInicial || (os as any).estado?.estadoInicial)],
    ["Após intervenção", textoOuNA(os.estadoEquipamento?.estadoFinal || (os as any).estado?.estadoFinal)],
  ])
  y += 3

  // ===================== 9 LOCAL E ASSINATURAS =====================
  {
    const SIG_BLOCK_H = 40
    tituloSecao("9  LOCAL E ASSINATURAS", SIG_BLOCK_H)
    y += 2

    const cidade = os.finalizacao?.cidade || os.empresa?.cidade || ""
    const uf = os.finalizacao?.uf || os.empresa?.uf || ""
    const local = [cidade, uf].filter(Boolean).join("/")
    const dataFin = formatarData(fin?.dataFinalizacao) || formatarData(os.finalizedAt) || dataEmissao
    setF("normal", 9, COLORS.text)
    doc.text([local, dataFin].filter(Boolean).join(", "), MARGIN, y + 3)
    y += 3

    const SIG_W = 59
    const linhaY = y + 21
    const xEng = MARGIN + 3
    const xRec = PAGE_W - MARGIN - 3 - 76
    const larguraRec = 76

    // Rubrica do engenheiro sobre a linha
    if (rubrica) {
      const maxH = 16
      let w = SIG_W
      let h = (w * rubrica.h) / rubrica.w
      if (h > maxH) {
        h = maxH
        w = (h * rubrica.w) / rubrica.h
      }
      try {
        doc.addImage(rubrica.data, "PNG", xEng + (SIG_W + 12 - w) / 2, linhaY - h + 0.4, w, h)
      } catch {
        /* ignora */
      }
    }

    doc.setDrawColor(...COLORS.dark)
    doc.setLineWidth(0.3)
    doc.line(xEng, linhaY, xEng + SIG_W + 12, linhaY)
    doc.line(xRec, linhaY, xRec + larguraRec, linhaY)

    const cxEng = xEng + (SIG_W + 12) / 2
    setF("bold", 8.5, COLORS.dark)
    doc.text(valor(os.finalizacao?.nomeEngenheiro), cxEng, linhaY + 5, { align: "center" })
    setF("normal", 7.5, COLORS.gray)
    let yy = linhaY + 9
    if (os.finalizacao?.cftEngenheiro) {
      doc.text(`CFT ${os.finalizacao.cftEngenheiro}`, cxEng, yy, { align: "center" })
      yy += 3.6
    }
    doc.text("Engenheiro Responsável", cxEng, yy, { align: "center" })

    const cxRec = xRec + larguraRec / 2
    setF("bold", 8.5, COLORS.dark)
    doc.text(valor(os.finalizacao?.nomeRecebedor || os.finalizacao?.responsavel || os.empresa?.responsavel), cxRec, linhaY + 5, {
      align: "center",
    })
    setF("normal", 7.5, COLORS.gray)
    doc.text("Responsável pelo Recebimento do Serviço", cxRec, linhaY + 9, { align: "center" })

    y = linhaY + 14
  }

  // ===================== ANEXO - REGISTROS FOTOGRÁFICOS =====================
  if (fotos.length > 0) {
    // Fotos sempre começam em página nova, depois das assinaturas
    let pagina = 0
    for (let i = 0; i < fotos.length; i++) {
      const posNaPagina = i % PHOTOS_PER_PAGE
      if (posNaPagina === 0) {
        novaPagina()
        if (pagina === 0) {
          setF("bold", 9, COLORS.primary)
          doc.text("ANEXO - REGISTROS FOTOGRÁFICOS", MARGIN, 29.2)
          doc.setDrawColor(...COLORS.primary)
          doc.setLineWidth(0.4)
          doc.line(MARGIN, 31.4, MARGIN + CONTENT_W, 31.4)
        }
        pagina++
      }
      const topo = pagina === 1 ? PHOTO_FIRST_TOP : PHOTO_NEXT_TOP
      const col = posNaPagina % 2
      const lin = Math.floor(posNaPagina / 2)
      const x = MARGIN + col * (PHOTO_W + PHOTO_GAP_X)
      const yy = topo + lin * PHOTO_PITCH_Y

      doc.setFillColor(...COLORS.photoBg)
      doc.rect(x, yy, PHOTO_W, PHOTO_H, "F")

      // foto inteira, centralizada (sem cortar)
      const f = fotos[i]
      const escala = Math.min(PHOTO_W / f.w, PHOTO_H / f.h)
      const w = f.w * escala
      const h = f.h * escala
      try {
        doc.addImage(f.data, "JPEG", x + (PHOTO_W - w) / 2, yy + (PHOTO_H - h) / 2, w, h, undefined, "FAST")
      } catch {
        setF("normal", 7, COLORS.gray)
        doc.text("Imagem indisponível", x + PHOTO_W / 2, yy + PHOTO_H / 2, { align: "center" })
      }

      // legenda: "Foto N"
      setF("bold", 7.5, COLORS.primary)
      doc.text(`Foto ${i + 1}`, x, yy + PHOTO_H + 4.6)
    }
  }

  // ===================== RODAPÉ + PAGINAÇÃO =====================
  const totalPages = doc.getNumberOfPages()
  const textoContato = [contato.empresa, contato.telefone, contato.email, contato.site].filter(Boolean).join("  |  ")
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i)
    doc.setDrawColor(...COLORS.line)
    doc.setLineWidth(0.25)
    doc.line(MARGIN, FOOTER_LINE_Y, PAGE_W - MARGIN, FOOTER_LINE_Y)
    setF("normal", 6.8, COLORS.gray)
    doc.text(textoContato, MARGIN, FOOTER_LINE_Y + 5)
    doc.text(`Página ${i} de ${totalPages}`, PAGE_W - MARGIN, FOOTER_LINE_Y + 5, { align: "right" })
  }

  return doc.output("blob")
}

export async function gerarPdfUrl(os: OrdemServico, opcoes?: OpcoesPdfOS): Promise<string> {
  const blob = await gerarPdfOS(os, opcoes)
  return URL.createObjectURL(blob)
}

export async function baixarPdfOS(os: OrdemServico, opcoes?: OpcoesPdfOS): Promise<void> {
  const blob = await gerarPdfOS(os, opcoes)
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `OS-${os.numero || os.id}.pdf`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
