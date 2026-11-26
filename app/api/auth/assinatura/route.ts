import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getCurrentUser } from "@/lib/auth"

const MAX_BYTES = 1_500_000 // ~1,5 MB em base64
const PNG_PREFIX = "data:image/png;base64,"

// GET - assinatura do usuário logado
export async function GET() {
  const usuario = await getCurrentUser()
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 })

  const u = await prisma.usuario.findUnique({ where: { id: usuario.id }, select: { assinatura: true } })
  return NextResponse.json({ assinatura: u?.assinatura || null })
}

// PUT - salva/substitui a assinatura (PNG em data URL)
export async function PUT(request: Request) {
  const usuario = await getCurrentUser()
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 })

  try {
    const { assinatura } = await request.json()
    if (typeof assinatura !== "string" || !assinatura.startsWith(PNG_PREFIX)) {
      return NextResponse.json({ error: "Envie uma imagem PNG" }, { status: 400 })
    }
    if (assinatura.length > MAX_BYTES) {
      return NextResponse.json({ error: "Imagem muito grande" }, { status: 413 })
    }
    await prisma.usuario.update({ where: { id: usuario.id }, data: { assinatura } })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error("Erro ao salvar assinatura:", error)
    return NextResponse.json({ error: "Erro ao salvar assinatura" }, { status: 500 })
  }
}

// DELETE - remove a assinatura
export async function DELETE() {
  const usuario = await getCurrentUser()
  if (!usuario) return NextResponse.json({ error: "Não autenticado" }, { status: 401 })

  await prisma.usuario.update({ where: { id: usuario.id }, data: { assinatura: null } })
  return NextResponse.json({ ok: true })
}
