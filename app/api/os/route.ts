import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { validateApiKey } from "@/lib/api-auth"

const noCacheHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
}

function mapOS(
  os: Omit<Awaited<ReturnType<typeof prisma.ordemServico.findUnique>>, "midias"> & {
    cliente?: Awaited<ReturnType<typeof prisma.cliente.findUnique>> | null
    equipamento?: Awaited<ReturnType<typeof prisma.equipamento.findUnique>> | null
    pecas: Awaited<ReturnType<typeof prisma.peca.findMany>>
    maoDeObra: Awaited<ReturnType<typeof prisma.maoDeObra.findMany>>
  },
) {
  if (!os) return null

  const empresa = (os.empresa as Record<string, string>) || {}
  const motivo = (os.motivo as Record<string, string>) || {}
  const intervencao = (os.intervencao as Record<string, string>) || {}
  const pendencias = (os.pendencias as Record<string, string>) || {}
  const estadoEquipamento = (os.estadoEquipamento as Record<string, string>) || {}
  const finalizacao = (os.finalizacao as Record<string, string>) || {}
  // Observação: midias (fotos/vídeos em base64) é intencionalmente omitido aqui.
  // A listagem não usa esse campo e ele pode ser muito pesado por registro;
  // ele é carregado sob demanda em /api/os/[id].

  return {
    id: os.id,
    numero: os.numero,
    status: os.status,
    currentStep: os.currentStep,
    createdAt: os.createdAt.toISOString(),
    updatedAt: os.updatedAt.toISOString(),
    finalizedAt: os.finalizedAt?.toISOString() || null,
    empresa: {
      razaoSocial: empresa.razaoSocial || "",
      nomeFantasia: empresa.nomeFantasia || "",
      cnpj: empresa.cnpj || "",
      cidade: empresa.cidade || "",
      uf: empresa.uf || "",
      telefone: empresa.telefone || "",
      email: empresa.email || "",
      emails: (empresa.emails as string[]) || [],
      responsavel: empresa.responsavel || "",
    },
    cliente: os.cliente
      ? {
          id: os.cliente.id,
          razaoSocial: os.cliente.razaoSocial,
          nomeFantasia: os.cliente.nomeFantasia,
          cnpj: os.cliente.cnpj,
          cidade: os.cliente.cidade,
          uf: os.cliente.uf,
          telefone: os.cliente.telefone,
          email: os.cliente.email,
          responsavel: os.cliente.responsavel,
          createdAt: os.cliente.createdAt.toISOString(),
        }
      : undefined,
    equipamento: os.equipamento
      ? {
          id: os.equipamento.id,
          clienteId: os.equipamento.clienteId,
          tipo: os.equipamento.tipo,
          fabricante: os.equipamento.fabricante,
          modelo: os.equipamento.modelo,
          numeroSerie: os.equipamento.numeroSerie,
          createdAt: os.equipamento.createdAt.toISOString(),
        }
      : undefined,
    motivo: {
      motivacaoServico: motivo.motivacaoServico || "",
      eventosRelevantes: motivo.eventosRelevantes || "",
    },
    intervencao: {
      tipo: intervencao.tipo || "",
      descricaoServicos: intervencao.descricaoServicos || "",
    },
    pecas: os.pecas.map((p) => ({
      id: p.id,
      nome: p.nome,
      modeloRef: p.modeloRef || "",
      numeroSerie: p.numeroSerie || "",
      observacoes: p.observacoes || "",
      quantidade: p.quantidade,
      categoria: p.categoria as "cliente" | "medical-spin",
      tipo: (p.tipo || "removida") as "removida" | "inclusa",
    })),
    maoDeObra: os.maoDeObra.map((m) => ({
      id: m.id,
      data: m.data,
      descricao: m.descricao,
      horas: m.horas,
    })),
    pendencias: {
      medicalSpin: pendencias.medicalSpin || "",
      cliente: pendencias.cliente || "",
    },
    estadoEquipamento: {
      estadoInicial: estadoEquipamento.estadoInicial || "",
      estadoFinal: estadoEquipamento.estadoFinal || "",
    },
    finalizacao: {
      cidade: finalizacao.cidade || "",
      uf: finalizacao.uf || "",
      nomeEngenheiro: finalizacao.nomeEngenheiro || "",
      cftEngenheiro: finalizacao.cftEngenheiro || "",
      nomeRecebedor: finalizacao.nomeRecebedor || "",
    },
    midias: {
      arquivos: [] as string[],
    },
  }
}

export async function GET(request: Request) {
  const auth = validateApiKey(request)
  if (!auth.valid) return auth.response

  try {
    const { searchParams } = new URL(request.url)
    const status = searchParams.get("status")
    const usuarioId = searchParams.get("usuarioId")

    // Suporta múltiplos status separados por vírgula (ex: "fechada,finalizada")
    const statusList = status ? status.split(",").map((s) => s.trim()) : null

    // Construir filtro
    const where: { status?: { in: string[] }; usuarioId?: string } = {}
    if (statusList) {
      where.status = { in: statusList }
    }
    if (usuarioId) {
      where.usuarioId = usuarioId
    }

    const ordens = await prisma.ordemServico.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      orderBy: { updatedAt: "desc" },
      // select explícito (em vez de include) para NÃO trazer a coluna `midias`,
      // que guarda fotos/vídeos em base64 e é a principal causa da lentidão
      // ao carregar listas. Ela só é necessária na tela de detalhe da OS.
      select: {
        id: true,
        numero: true,
        status: true,
        currentStep: true,
        createdAt: true,
        updatedAt: true,
        finalizedAt: true,
        empresa: true,
        motivo: true,
        intervencao: true,
        pendencias: true,
        estadoEquipamento: true,
        finalizacao: true,
        cliente: true,
        equipamento: true,
        pecas: true,
        maoDeObra: true,
      },
    })

    return NextResponse.json(ordens.map(mapOS).filter(Boolean), { headers: noCacheHeaders })
  } catch (error) {
    console.error("Erro ao buscar ordens de serviço:", error)
    return NextResponse.json({ error: "Erro ao buscar ordens de serviço" }, { status: 500, headers: noCacheHeaders })
  }
}

export async function POST(request: Request) {
  const auth = validateApiKey(request)
  if (!auth.valid) return auth.response

  try {
    const data = await request.json()

    const os = await prisma.ordemServico.create({
      data: {
        numero: data.numero || `OS-${Date.now()}`,
        status: data.status || "rascunho",
        currentStep: data.currentStep || 1,
        empresa: data.empresa || {},
        clienteId: data.cliente?.id || null,
        equipamentoId: data.equipamento?.id || null,
        usuarioId: data.usuarioResponsavel?.id || null,
        motivo: data.motivo || {},
        intervencao: data.intervencao || {},
        pendencias: data.pendencias || {},
        estadoEquipamento: data.estadoEquipamento || {},
        finalizacao: data.finalizacao || {},
        midias: data.midias || {},
      },
      include: {
        cliente: true,
        equipamento: true,
        pecas: true,
        maoDeObra: true,
      },
    })

    // Associar cliente ao departamento do tecnico quando a OS e criada
    const clienteId = data.cliente?.id
    const usuarioResponsavel = data.usuarioResponsavel
    
    if (clienteId && usuarioResponsavel?.departamentos?.length > 0) {
      for (const dep of usuarioResponsavel.departamentos) {
        try {
          // Verifica se ja existe a associacao
          const existente = await prisma.clienteDepartamento.findUnique({
            where: {
              clienteId_departamentoId: {
                clienteId,
                departamentoId: dep.id
              }
            }
          })
          
          if (!existente) {
            // Cria a associacao cliente-departamento com o tecnico responsavel
            await prisma.clienteDepartamento.create({
              data: {
                clienteId,
                departamentoId: dep.id,
                usuarioResponsavelId: usuarioResponsavel.id
              }
            })
          } else if (!existente.usuarioResponsavelId) {
            // Atualiza o responsavel se nao havia um
            await prisma.clienteDepartamento.update({
              where: { id: existente.id },
              data: { usuarioResponsavelId: usuarioResponsavel.id }
            })
          }
        } catch (assocError) {
          console.error("Erro ao associar cliente ao departamento:", assocError)
        }
      }
    }

    return NextResponse.json(mapOS(os), { headers: noCacheHeaders })
  } catch (error) {
    console.error("Erro ao criar ordem de serviço:", error)
    return NextResponse.json({ error: "Erro ao criar ordem de serviço" }, { status: 500, headers: noCacheHeaders })
  }
}
