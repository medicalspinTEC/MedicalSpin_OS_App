import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { validateApiKey } from "@/lib/api-auth"

const noCacheHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
}

// Endpoint dedicado e leve para buscar só as mídias (fotos/vídeos em base64)
// de uma OS. Usado pela etapa 9 do assistente para carregar as fotos em
// segundo plano, sem atrasar a exibição das etapas 1-8, que não usam esse
// campo.
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = validateApiKey(request)
  if (!auth.valid) return auth.response

  try {
    const { id } = await params
    const os = await prisma.ordemServico.findUnique({
      where: { id },
      select: { midias: true },
    })

    if (!os) {
      return NextResponse.json({ error: "Ordem de serviço não encontrada" }, { status: 404, headers: noCacheHeaders })
    }

    return NextResponse.json({ midias: os.midias || {} }, { headers: noCacheHeaders })
  } catch (error) {
    console.error("Erro ao buscar mídias da ordem de serviço:", error)
    return NextResponse.json({ error: "Erro ao buscar mídias" }, { status: 500, headers: noCacheHeaders })
  }
}
