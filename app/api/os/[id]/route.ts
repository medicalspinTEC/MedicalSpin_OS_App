import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { validateApiKey } from "@/lib/api-auth"
import { enviarNotificacaoStatus } from "@/lib/webhook-notificacao"

const noCacheHeaders = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
  Pragma: "no-cache",
  Expires: "0",
}

function generateOSName(data: {
  empresa?: { razaoSocial?: string; cnpj?: string }
  cliente?: { razaoSocial?: string; cnpj?: string }
  numero?: string
  finalizedAt?: Date | null
}) {
  const razaoSocial = data.empresa?.razaoSocial || data.cliente?.razaoSocial
  const cnpj = data.empresa?.cnpj || data.cliente?.cnpj

  if (razaoSocial && cnpj) {
    const dataFinalizacao = data.finalizedAt || new Date()
    // Importante: especificar o timeZone explicitamente. O servidor roda em
    // UTC, então sem isso o nome da OS saía 3h à frente do horário real de
    // Brasília (America/Sao_Paulo).
    const dataStr = dataFinalizacao
      .toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
      .replace(/\//g, "-")
    // Adiciona hora e minuto para diferenciar OS do mesmo dia
    const horaStr = dataFinalizacao
      .toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
      .replace(":", "h")
    const nomeFormatado = razaoSocial.replace(/\s+/g, "_").substring(0, 30)
    const cnpjFormatado = cnpj.replace(/[^\d]/g, "")
    return `OS_${nomeFormatado}_${cnpjFormatado}_${dataStr}_${horaStr}`
  }
  return data.numero || `OS-${Date.now()}`
}

function mapOS(
  os: Awaited<ReturnType<typeof prisma.ordemServico.findUnique>> & {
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
  const midias = (os.midias as { arquivos?: string[] }) || {}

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
      arquivos: midias.arquivos || [],
    },
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = validateApiKey(request)
  if (!auth.valid) return auth.response

  try {
    const { id } = await params
    const { searchParams } = new URL(request.url)
    // Por padrão NÃO traz `midias` (fotos/vídeos em base64) — é o campo mais
    // pesado da OS e a maioria das telas (etapas 1-8, listagens, tela da
    // solicitação vinculada) não precisa dele. Use ?midias=1 quando precisar
    // (ex.: tela de visualização da OS finalizada).
    const incluirMidias = searchParams.get("midias") === "1"

    const os = await prisma.ordemServico.findUnique({
      where: { id },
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
        ...(incluirMidias ? { midias: true, usuario: { select: { assinatura: true } } } : {}),
        cliente: true,
        equipamento: true,
        pecas: true,
        maoDeObra: true,
      },
    })
    if (!os) {
      return NextResponse.json({ error: "Ordem de serviço não encontrada" }, { status: 404, headers: noCacheHeaders })
    }

    // Buscar solicitação vinculada para obter o protocolo e id
    let solicitacaoProtocolo: string | null = null
    let solicitacaoId: string | null = null
    try {
      const solicitacao = await prisma.solicitacao.findFirst({
        where: { ordemServicoId: id },
        select: { id: true, protocolo: true },
      })
      solicitacaoProtocolo = solicitacao?.protocolo || null
      solicitacaoId = solicitacao?.id || null
    } catch {
      // tabela pode não existir ainda
    }

    // Assinatura (rubrica) do usuário que criou a OS, usada no PDF (só com ?midias=1)
    const assinaturaEngenheiro: string | null = (os as any).usuario?.assinatura || null

    return NextResponse.json({ ...mapOS(os as any), assinaturaEngenheiro, solicitacaoProtocolo, solicitacaoId }, { headers: noCacheHeaders })
  } catch (error) {
    console.error("Erro ao buscar ordem de serviço:", error)
    return NextResponse.json({ error: "Erro ao buscar ordem de serviço" }, { status: 500, headers: noCacheHeaders })
  }
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = validateApiKey(request)
  if (!auth.valid) return auth.response

  try {
    const { id } = await params
    const data = await request.json()

    // Buscar apenas os campos leves necessários para calcular o número da OS
    // e para checar mudança de cliente — sem trazer `midias` (pode ser vários
    // MB de fotos/vídeos), que não é usado aqui.
    const osAtual = await prisma.ordemServico.findUnique({
      where: { id },
      select: { clienteId: true, status: true, empresa: true, numero: true },
    })

    if (!osAtual) {
      return NextResponse.json({ error: "Ordem de serviço não encontrada" }, { status: 404, headers: noCacheHeaders })
    }

    // Determinar a data de finalização (só quando o status está de fato mudando nesta chamada)
    const isFinalizando = data.status === "finalizada" || data.status === "fechada"
    const finalizedAt = isFinalizando ? new Date() : undefined

    // Usa os dados da empresa enviados nesta etapa, ou os já salvos, para gerar o nome da OS.
    // A maioria das etapas (2 a 8) não envia `empresa`/`cliente`, então sem esse fallback
    // o nome da OS seria recalculado com dados vazios a cada "Salvar".
    const empresaParaNome = data.empresa ?? osAtual.empresa
    const numero = generateOSName({
      empresa: empresaParaNome,
      cliente: data.cliente,
      numero: osAtual.numero,
      finalizedAt,
    })

    // Monta o update apenas com os campos que essa etapa realmente enviou.
    // Etapas que não mexem em `midias`, `pecas` ou `mão de obra` não devem
    // reescrever essas colunas — é isso que fazia cada etapa do assistente
    // ficar lenta (reenviando fotos/vídeos e recriando linhas sem necessidade).
    const updateData: Record<string, unknown> = { numero }
    if (data.status !== undefined) updateData.status = data.status
    if (data.currentStep !== undefined) updateData.currentStep = data.currentStep
    if (isFinalizando) updateData.finalizedAt = finalizedAt
    if (data.empresa !== undefined) updateData.empresa = data.empresa
    if (data.cliente !== undefined) updateData.clienteId = data.cliente?.id || null
    if (data.equipamento !== undefined) updateData.equipamentoId = data.equipamento?.id || null
    if (data.motivo !== undefined) updateData.motivo = data.motivo
    if (data.intervencao !== undefined) updateData.intervencao = data.intervencao
    if (data.pendencias !== undefined) updateData.pendencias = data.pendencias
    if (data.estadoEquipamento !== undefined) updateData.estadoEquipamento = data.estadoEquipamento
    if (data.finalizacao !== undefined) updateData.finalizacao = data.finalizacao
    if (data.midias !== undefined) updateData.midias = data.midias

    // Atualizar a OS
    const os = await prisma.ordemServico.update({
      where: { id },
      data: updateData,
      include: {
        cliente: true,
        equipamento: true,
        pecas: true,
        maoDeObra: true,
      },
    })

    // Gerenciar associacao cliente-departamento
    const clienteId = data.cliente?.id
    const usuarioResponsavel = data.usuarioResponsavel
    const clienteAnterior = osAtual?.clienteId

    // Se mudou o cliente ou e uma nova atribuicao, associar ao departamento
    if (clienteId && usuarioResponsavel?.departamentos?.length > 0 && clienteId !== clienteAnterior) {
      for (const dep of usuarioResponsavel.departamentos) {
        try {
          const existente = await prisma.clienteDepartamento.findUnique({
            where: {
              clienteId_departamentoId: {
                clienteId,
                departamentoId: dep.id
              }
            }
          })
          
          if (!existente) {
            await prisma.clienteDepartamento.create({
              data: {
                clienteId,
                departamentoId: dep.id,
                usuarioResponsavelId: usuarioResponsavel.id
              }
            })
          } else if (!existente.usuarioResponsavelId) {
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

    // Atualizar peças - deletar antigas e inserir novas
    // (só quando esta etapa enviou `pecas` — evita deletar/recriar as linhas
    // a cada save de outras etapas que não mexem em peças)
    if (data.pecas !== undefined) {
      await prisma.peca.deleteMany({ where: { osId: id } })
      if (data.pecas.length > 0) {
        await prisma.peca.createMany({
          data: data.pecas.map(
            (p: {
              nome: string
              modeloRef?: string
              numeroSerie?: string
              observacoes?: string
              quantidade: number
              categoria: string
              tipo?: string
            }) => ({
              osId: id,
              nome: p.nome,
              modeloRef: p.modeloRef || null,
              numeroSerie: p.numeroSerie || null,
              observacoes: p.observacoes || null,
              quantidade: p.quantidade,
              categoria: p.categoria,
              tipo: p.tipo || "removida",
            }),
          ),
        })
      }
    }

    // Atualizar mão de obra - deletar antigas e inserir novas
    // (só quando esta etapa enviou `maoDeObra`)
    if (data.maoDeObra !== undefined) {
      await prisma.maoDeObra.deleteMany({ where: { osId: id } })
      if (data.maoDeObra.length > 0) {
        await prisma.maoDeObra.createMany({
          data: data.maoDeObra.map((m: { data: string; descricao: string; horas: number }) => ({
            osId: id,
            data: m.data,
            descricao: m.descricao,
            horas: m.horas,
          })),
        })
      }
    }

    // Quando OS e finalizada, marcar solicitacoes vinculadas como finalizadas
    if (data.status === "finalizada") {
      try {
        // Buscar solicitacoes vinculadas antes de atualizar para capturar status anterior
        const solicitacoesVinculadas = await prisma.solicitacao.findMany({
          where: { ordemServicoId: id },
          include: { cliente: true },
        })

        await prisma.solicitacao.updateMany({
          where: { ordemServicoId: id },
          data: { status: "finalizada" },
        })

        // Registrar historico de status e enviar notificacoes para cada solicitacao vinculada
        for (const sol of solicitacoesVinculadas) {
          // Registrar historico de status para que o cliente veja a mudanca
          if (sol.status !== "finalizada") {
            try {
              await prisma.historicoStatusSolicitacao.create({
                data: {
                  solicitacaoId: sol.id,
                  status: "finalizada",
                  observacao: "Solicitação finalizada automaticamente ao concluir a Ordem de Servico",
                  usuarioNome: data.finalizacao?.nomeEngenheiro || null,
                },
              })
            } catch (histErr) {
              console.error("Erro ao registrar historico da solicitacao", sol.id, histErr)
            }
          }

          // Enviar webhook de notificacao para solicitacoes vinculadas com cliente
          if (sol.cliente && (sol.cliente.notifEmail || sol.cliente.notifWhatsapp)) {
            try {
              await enviarNotificacaoStatus(
                {
                  id: sol.cliente.id,
                  razaoSocial: sol.cliente.razaoSocial,
                  nomeFantasia: sol.cliente.nomeFantasia,
                  cnpj: sol.cliente.cnpj,
                  email: sol.cliente.email,
                  telefone: sol.cliente.telefone,
                  notifEmail: sol.cliente.notifEmail,
                  notifWhatsapp: sol.cliente.notifWhatsapp,
                },
                {
                  id: sol.id,
                  protocolo: sol.protocolo,
                  descricaoProblema: sol.descricaoProblema,
                  urgencia: sol.urgencia,
                },
                sol.status,
                "finalizada"
              )
            } catch (notifErr) {
              console.error("Erro ao notificar solicitacao", sol.id, notifErr)
            }
          }
        }
      } catch (solError) {
        console.error("Erro ao atualizar solicitacoes vinculadas:", solError)
      }

      // Remover associacao cliente-departamento quando a OS e finalizada
      // Verifica se nao ha outras OS em andamento para este cliente
      if (clienteId) {
        try {
          // Buscar todas as associacoes do cliente
          const associacoes = await prisma.clienteDepartamento.findMany({
            where: { clienteId }
          })

          for (const assoc of associacoes) {
            // Verificar se existe outra OS (rascunho ou fechada) para este cliente neste departamento
            // Buscar usuarios do departamento
            const usuariosDep = await prisma.usuarioDepartamento.findMany({
              where: { departamentoId: assoc.departamentoId },
              select: { usuarioId: true }
            })

            // Verificar se ha outras OS em andamento vinculadas a este cliente
            // (com status rascunho ou fechada, excluindo a OS atual)
            const outrasOsEmAndamento = await prisma.ordemServico.findMany({
              where: {
                clienteId,
                id: { not: id },
                status: { in: ["rascunho", "fechada"] }
              }
            })

            // Se nao ha outras OS em andamento, remove a associacao
            if (outrasOsEmAndamento.length === 0) {
              await prisma.clienteDepartamento.delete({
                where: { id: assoc.id }
              })
            }
          }
        } catch (desassocError) {
          console.error("Erro ao desassociar cliente do departamento:", desassocError)
        }
      }
    }

    // Buscar OS atualizada com relacionamentos
    const updatedOS = await prisma.ordemServico.findUnique({
      where: { id },
      include: {
        cliente: true,
        equipamento: true,
        pecas: true,
        maoDeObra: true,
      },
    })

    return NextResponse.json(mapOS(updatedOS!), { headers: noCacheHeaders })
  } catch (error) {
    console.error("Erro ao atualizar ordem de serviço:", error)
    return NextResponse.json({ error: "Erro ao atualizar ordem de serviço" }, { status: 500, headers: noCacheHeaders })
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = validateApiKey(request)
  if (!auth.valid) return auth.response

  try {
    const { id } = await params
    await prisma.ordemServico.delete({ where: { id } })
    return NextResponse.json({ success: true }, { headers: noCacheHeaders })
  } catch (error) {
    console.error("Erro ao excluir ordem de serviço:", error)
    return NextResponse.json({ error: "Erro ao excluir ordem de serviço" }, { status: 500, headers: noCacheHeaders })
  }
}
