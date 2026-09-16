"use client"

import { useEffect, useState, useRef } from "react"
import { useRouter, useParams } from "next/navigation"
import { getOrdemServico, getOrdemServicoMidias, saveOrdemServico, type OrdemServico } from "@/lib/storage"
import { OSStepIndicator } from "@/components/os/step-indicator"
import { Step1DadosEmpresa } from "@/components/os/steps/step1-empresa"
import { Step2DadosEquipamento } from "@/components/os/steps/step2-equipamento"
import { Step3MotivoEventos } from "@/components/os/steps/step3-motivo"
import { Step4Intervencao } from "@/components/os/steps/step4-intervencao"
import { Step5Pecas } from "@/components/os/steps/step5-pecas"
import { Step6MaoObra } from "@/components/os/steps/step6-mao-obra"
import { Step7Pendencias } from "@/components/os/steps/step7-pendencias"
import { Step8EstadoEquipamento } from "@/components/os/steps/step8-estado"
import { Step9Finalizacao } from "@/components/os/steps/step9-finalizacao"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Save, Loader2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/components/auth-provider"
import Link from "next/link"

export default function OSEtapaPage() {
  const params = useParams()
  const id = params.id as string
  const step = params.step as string

  return <OSEtapaPageClient id={id} step={step} />
}

function OSEtapaPageClient({ id, step }: { id: string; step: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const { usuario } = useAuth()
  const [os, setOs] = useState<OrdemServico | null>(null)
  const [loading, setLoading] = useState(true)
  const currentStep = Number.parseInt(step)
  const stepDataRef = useRef<any>(null)

  useEffect(() => {
    let cancelado = false

    async function loadOS() {
      setLoading(true)
      try {
        // Busca "leve" (sem fotos/vídeos) para as etapas ficarem rápidas.
        const osData = await getOrdemServico(id)
        if (!osData) {
          toast({
            title: "Erro",
            description: "Ordem de Serviço não encontrada",
            variant: "destructive",
          })
          router.push("/")
          return
        }
        if (cancelado) return
        setOs(osData)
      } catch (error) {
        console.error("Erro ao carregar OS:", error)
        toast({
          title: "Erro",
          description: "Erro ao carregar Ordem de Serviço",
          variant: "destructive",
        })
      } finally {
        if (!cancelado) setLoading(false)
      }

      // Carrega as mídias em segundo plano, sem bloquear a exibição das
      // etapas 1-8 — só a etapa 9 (fotos) realmente precisa desse dado.
      try {
        const midias = await getOrdemServicoMidias(id)
        if (!cancelado) {
          setOs((prev) => (prev ? { ...prev, midias } : prev))
        }
      } catch (error) {
        console.error("Erro ao carregar mídias da OS:", error)
      }
    }

    loadOS()
    return () => {
      cancelado = true
    }
  }, [id])

  const handleSave = async (data: Partial<OrdemServico>, goToNext = false) => {
    if (!os) return

    const novoStep = goToNext ? currentStep + 1 : currentStep
    const updatedOS = {
      ...os,
      ...data,
      currentStep: novoStep,
    }

    // Preparar dados do usuario para associacao cliente-departamento
    const usuarioOS = usuario ? {
      id: usuario.id,
      nome: usuario.nome,
      departamentos: usuario.departamentos
    } : undefined

    try {
      // Envia só o que mudou nesta etapa (+ id/currentStep) em vez da OS
      // inteira — evita reenviar fotos/vídeos, peças e mão de obra que essa
      // etapa nem tocou.
      await saveOrdemServico({ id: os.id, ...data, currentStep: novoStep }, usuarioOS)
      setOs(updatedOS)

      toast({
        title: "Salvo",
        description: "Rascunho salvo com sucesso!",
      })

      if (goToNext && currentStep < 9) {
        router.push(`/os/${id}/etapa/${currentStep + 1}`)
      }
    } catch (error) {
      console.error("Erro ao salvar:", error)
      toast({
        title: "Erro",
        description: "Erro ao salvar dados",
        variant: "destructive",
      })
    }
  }

  const handleSaveDraft = async () => {
    if (!stepDataRef.current) {
      toast({
        title: "Erro",
        description: "Não foi possível salvar o rascunho. Por favor, tente novamente.",
        variant: "destructive",
      })
      return
    }

    const currentData = stepDataRef.current.getCurrentData()

    if (!os) return

    const updatedOS = {
      ...os,
      ...currentData,
      currentStep: currentStep,
    }

    const usuarioOS = usuario ? {
      id: usuario.id,
      nome: usuario.nome,
      departamentos: usuario.departamentos
    } : undefined

    try {
      await saveOrdemServico({ id: os.id, ...currentData, currentStep }, usuarioOS)

      toast({
        title: "Rascunho salvo!",
        description: "Seu progresso foi salvo com sucesso.",
      })

      router.push("/os/rascunhos")
    } catch (error) {
      console.error("Erro ao salvar rascunho:", error)
      toast({
        title: "Erro",
        description: "Erro ao salvar rascunho",
        variant: "destructive",
      })
    }
  }

  const handleFinalizar = async (data: Partial<OrdemServico>) => {
    if (!os) return

    const updatedOS = {
      ...os,
      ...data,
      status: "finalizada" as const,
      finalizedAt: new Date().toISOString(),
    }

    const usuarioOS = usuario ? {
      id: usuario.id,
      nome: usuario.nome,
      departamentos: usuario.departamentos
    } : undefined

    try {
      // Uma única chamada com os dados da etapa + status: evita um segundo
      // PUT redundante e garante que o nome do engenheiro (finalizacao) chega
      // junto da mudança de status para o histórico/notificações.
      await saveOrdemServico({ id: os.id, ...data, status: "finalizada", finalizedAt: updatedOS.finalizedAt }, usuarioOS)
      setOs(updatedOS)

      toast({
        title: "Sucesso!",
        description: "Ordem de Serviço finalizada com sucesso!",
      })

      router.push(`/os/${id}/visualizar`)
    } catch (error) {
      console.error("Erro ao finalizar:", error)
      toast({
        title: "Erro",
        description: "Erro ao finalizar OS",
        variant: "destructive",
      })
    }
  }

  const handleFechar = async (data: Partial<OrdemServico>) => {
    if (!os) return

    const updatedOS = {
      ...os,
      ...data,
      status: "fechada" as const,
      finalizedAt: new Date().toISOString(),
    }

    const usuarioOS = usuario ? {
      id: usuario.id,
      nome: usuario.nome,
      departamentos: usuario.departamentos
    } : undefined

    try {
      await saveOrdemServico({ id: os.id, ...data, status: "fechada", finalizedAt: updatedOS.finalizedAt }, usuarioOS)

      toast({
        title: "OS Fechada!",
        description: "Ordem de Serviço fechada. Ainda pode ser editada até ser finalizada.",
      })

      router.push(`/historico`)
    } catch (error) {
      console.error("Erro ao fechar:", error)
      toast({
        title: "Erro",
        description: "Erro ao fechar OS",
        variant: "destructive",
      })
    }
  }

  const handlePrevious = () => {
    if (currentStep > 1) {
      router.push(`/os/${id}/etapa/${currentStep - 1}`)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  if (!os) return null

  return (
    <div className="min-h-screen bg-muted/30">

      

      <main className="container mx-auto px-4 py-8 max-w-5xl">

        <OSStepIndicator currentStep={currentStep} osNumber={os.numero} osId={id} os={os} />

        <div className="mt-6">
          <Button asChild variant="ghost" size="sm" className="mb-4">
            <Link href="/os/rascunhos">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Voltar
            </Link>
          </Button>
          {currentStep === 1 && <Step1DadosEmpresa os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 2 && <Step2DadosEquipamento os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 3 && <Step3MotivoEventos os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 4 && <Step4Intervencao os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 5 && <Step5Pecas os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 6 && <Step6MaoObra os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 7 && <Step7Pendencias os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 8 && <Step8EstadoEquipamento os={os} onSave={handleSave} ref={stepDataRef} />}
          {currentStep === 9 && (
            <Step9Finalizacao
              os={os}
              onSave={handleSave}
              onFinalizar={handleFinalizar}
              onFechar={handleFechar}
              onSaveDraft={handleSaveDraft}
              ref={stepDataRef}
            />
          )}
        </div>

        <div className="flex gap-3 mt-8">
          {currentStep > 1 && (
            <Button variant="outline" onClick={handlePrevious} className="bg-transparent">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Anterior
            </Button>
          )}
          <div className="flex-1" />
          {currentStep < 9 && (
            <Button variant="outline" onClick={handleSaveDraft} className="bg-transparent">
              <Save className="h-4 w-4 mr-2" />
              Salvar Rascunho
            </Button>
          )}
        </div>
      </main>
    </div>
  )
}
