"use client"

import { useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { getOSHistorico, deleteOrdemServico, getOrdemServico, type OrdemServico, getOSFinalizadas } from "@/lib/storage"
import { FileText, Search, Eye, Trash2, Download, Loader2, Mail, Pencil } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useToast } from "@/hooks/use-toast"
import { baixarPdfOS, gerarPdfOS } from "@/lib/pdf-generator"
import { ArrowLeft } from "lucide-react"
import useSWR from "swr"
import { useAuth } from "@/components/auth-provider"
import { EmailModal } from "@/components/email-modal"

export default function HistoricoPage() {
  const [search, setSearch] = useState("")
  const [filtroMes, setFiltroMes] = useState("todos")
  const [osToDelete, setOsToDelete] = useState<OrdemServico | null>(null)
  const [baixandoPdf, setBaixandoPdf] = useState<string | null>(null)
  const [enviandoEmail, setEnviandoEmail] = useState<string | null>(null)
  const [emailModalOpen, setEmailModalOpen] = useState(false)
  const [emailModalOS, setEmailModalOS] = useState<OrdemServico | null>(null)
  const { toast } = useToast()
  const { config } = useAuth()

  const {
    data: ordensRaw = [],
    isLoading: loading,
    mutate,
  } = useSWR("os-historico", getOSHistorico, {
    revalidateOnFocus: true,
    revalidateOnMount: true,
    dedupingInterval: 0,
  })

  // Ordenar por data de finalização
  const ordens = [...ordensRaw].sort((a, b) => new Date(b.finalizedAt!).getTime() - new Date(a.finalizedAt!).getTime())

  const handleDelete = async () => {
    if (osToDelete) {
      try {
        // Envia webhook de exclusão (não bloqueia a exclusão local)
        fetch(
          "https://n8n-www4kggggc4c8k8ow4w8g4g0.95.217.164.173.sslip.io/webhook/40aa4c15-e9ff-4960-a1ee-94a8b6fdf64b",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: osToDelete.id,
              idUnico: osToDelete.idUnico || null,
              numero: osToDelete.numero,
              nome: osToDelete.nome,
              cliente: osToDelete.cliente?.razaoSocial || osToDelete.cliente?.nomeFantasia || "",
              excluidoEm: new Date().toISOString(),
            }),
          }
        ).catch((err) => console.error("Erro ao enviar webhook de exclusão:", err))

        await deleteOrdemServico(osToDelete.id)
        toast({
          title: "OS excluída",
          description: `A ordem de serviço ${osToDelete.numero} foi removida do histórico.`,
        })
        setOsToDelete(null)
        await mutate()
      } catch (error) {
        toast({
          title: "Erro",
          description: "Não foi possível excluir a OS. Tente novamente.",
          variant: "destructive",
        })
      }
    }
  }

  const handleBaixar = async (os: OrdemServico) => {
    setBaixandoPdf(os.id)
    try {
      // A OS na lista vem sem as fotos (carregamento leve) — busca a versão
      // completa só agora, no momento em que o PDF realmente precisa delas.
      const osCompleta = await getOrdemServico(os.id, { comMidias: true })
      await baixarPdfOS(osCompleta || os)
      toast({
        title: "Download iniciado",
        description: "O PDF da OS esta sendo baixado.",
      })
    } catch (error) {
      console.error("Erro ao baixar PDF:", error)
      toast({
        title: "Erro",
        description: "Erro ao gerar o PDF. Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setBaixandoPdf(null)
    }
  }

  const [emailModalLoadingId, setEmailModalLoadingId] = useState<string | null>(null)

  const handleAbrirEmailModal = async (os: OrdemServico) => {
    setEmailModalLoadingId(os.id)
    try {
      // A OS da lista vem sem fotos; o modal precisa delas para o preview
      // e para o botão "Baixar PDF".
      const osCompleta = await getOrdemServico(os.id, { comMidias: true })
      setEmailModalOS(osCompleta || os)
      setEmailModalOpen(true)
    } finally {
      setEmailModalLoadingId(null)
    }
  }

  const handleEnviarEmailFromModal = async (data: {
    destinatarios: string[]
    assunto: string
    os: OrdemServico
  }) => {
    const { destinatarios, assunto, os } = data

    if (destinatarios.length === 0) {
      toast({
        title: "Email nao encontrado",
        description: "Adicione pelo menos um destinatario.",
        variant: "destructive",
      })
      return
    }

    setEnviandoEmail(os.id)

    try {
      // Idem ao download: busca a OS completa (com fotos) só na hora de
      // gerar o PDF a ser anexado ao email.
      const osCompleta = (await getOrdemServico(os.id, { comMidias: true })) || os

      // Gerar PDF localmente
      const pdfBlob = await gerarPdfOS(osCompleta)
      
      // Converter blob para base64 para envio
      const reader = new FileReader()
      const pdfBase64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const result = reader.result as string
          resolve(result.split(",")[1])
        }
        reader.onerror = reject
        reader.readAsDataURL(pdfBlob)
      })

      // Enviar email com PDF anexado
      const response = await fetch(
        "https://n8n-www4kggggc4c8k8ow4w8g4g0.95.217.164.173.sslip.io/webhook/6c58efc2-699c-4c59-8be2-2b7169900363",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: destinatarios[0],
            emails: destinatarios,
            assunto: assunto,
            osNumero: os.numero,
            osNome: os.nome,
            cliente: os.cliente?.razaoSocial || os.cliente?.nomeFantasia,
            equipamento: os.equipamento?.tipo,
            dataFinalizacao: os.finalizedAt,
            pdfBase64: pdfBase64,
            pdfNome: `OS-${os.numero}.pdf`,
          }),
        }
      )

      if (response.ok) {
        const emailsEnviados = destinatarios.length > 1 
          ? `${destinatarios.length} destinatarios (${destinatarios.join(", ")})`
          : destinatarios[0]
        toast({
          title: "Email enviado!",
          description: `Email enviado com sucesso para ${emailsEnviados}`,
        })
        setEmailModalOpen(false)
        setEmailModalOS(null)
      } else {
        throw new Error("Erro ao enviar email")
      }
    } catch (error) {
      console.error("Erro ao enviar email:", error)
      toast({
        title: "Erro ao enviar email",
        description: "Nao foi possivel enviar o email. Tente novamente.",
        variant: "destructive",
      })
    } finally {
      setEnviandoEmail(null)
    }
  }

  const filteredOrdens = ordens.filter((os) => {
    const matchSearch =
      os.numero.toLowerCase().includes(search.toLowerCase()) ||
      os.cliente?.razaoSocial?.toLowerCase().includes(search.toLowerCase()) ||
      os.cliente?.nomeFantasia?.toLowerCase().includes(search.toLowerCase()) ||
      os.equipamento?.tipo?.toLowerCase().includes(search.toLowerCase())

    if (!matchSearch) return false

    if (filtroMes === "todos") return true

    const osDate = new Date(os.finalizedAt!)
    const now = new Date()
    const mesAtual = now.getMonth()
    const anoAtual = now.getFullYear()

    if (filtroMes === "este-mes") {
      return osDate.getMonth() === mesAtual && osDate.getFullYear() === anoAtual
    } else if (filtroMes === "ultimo-mes") {
      const ultimoMes = new Date(anoAtual, mesAtual - 1)
      return osDate.getMonth() === ultimoMes.getMonth() && osDate.getFullYear() === ultimoMes.getFullYear()
    }

    return true
  })

  return (
    <div className="min-h-screen bg-muted/30">
      <main className="container mx-auto px-4 py-4 md:py-8">
        <div className="mb-6">
          <Button asChild variant="ghost" size="sm" className="mb-2 md:mb-4">
            <Link href="/">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Voltar
            </Link>
          </Button>
          <h1 className="text-2xl md:text-3xl font-semibold text-foreground">Histórico de OS</h1>
          <p className="text-sm md:text-base text-muted-foreground mt-1">Ordens de serviço finalizadas</p>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por número, cliente ou equipamento..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select value={filtroMes} onValueChange={setFiltroMes}>
            <SelectTrigger className="sm:w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os períodos</SelectItem>
              <SelectItem value="este-mes">Este mês</SelectItem>
              <SelectItem value="ultimo-mes">Último mês</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-3 md:gap-4 grid-cols-2 mb-6">
          <Card>
            <CardHeader className="p-4 md:p-6 pb-2 md:pb-3">
              <CardDescription className="text-xs md:text-sm">Total de OS</CardDescription>
              <CardTitle className="text-2xl md:text-3xl">{filteredOrdens.length}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="p-4 md:p-6 pb-2 md:pb-3">
              <CardDescription className="text-xs md:text-sm">Período</CardDescription>
              <CardTitle className="text-lg md:text-3xl text-blue-600">
                {filtroMes === "todos" ? "Todos" : filtroMes === "este-mes" ? "Este mês" : "Último mês"}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* OS List */}
        {loading ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <p className="text-muted-foreground">Carregando histórico...</p>
            </CardContent>
          </Card>
        ) : filteredOrdens.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12">
              <div className="p-4 bg-muted rounded-full mb-4">
                <FileText className="h-8 w-8 text-muted-foreground" />
              </div>
              <h3 className="text-lg font-semibold mb-2">Nenhuma OS finalizada</h3>
              <p className="text-sm text-muted-foreground mb-4">
                {search || filtroMes !== "todos" ? "Tente ajustar os filtros" : "As OS finalizadas aparecerão aqui"}
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-3 md:gap-4">
            {filteredOrdens.map((os) => {
              return (
                <Card key={os.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-3 sm:p-4 md:p-6">
                    <div className="flex flex-col gap-3 md:gap-4">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 md:gap-3 mb-2">
                          <h3 className="text-sm sm:text-base md:text-lg font-semibold truncate max-w-[200px] sm:max-w-none">{os.numero}</h3>
                          {os.status === "finalizada" ? (
                            <Badge variant="default" className="bg-green-600 text-xs">
                              Finalizada
                            </Badge>
                          ) : (
                            <Badge variant="default" className="bg-amber-500 text-xs">
                              Fechada
                            </Badge>
                          )}
                          {os.pendencias.possuiPendencias && (
                            <Badge variant="secondary" className="bg-orange-100 text-orange-700 text-xs hidden sm:inline-flex">
                              Com Pendências
                            </Badge>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 sm:gap-2 md:gap-3 text-xs sm:text-sm">
                          <div className="flex flex-wrap gap-1">
                            <span className="text-muted-foreground">Cliente:</span>
                            <span className="font-medium text-foreground truncate">
                              {os.cliente?.razaoSocial || os.cliente?.nomeFantasia || "-"}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <span className="text-muted-foreground">Equipamento:</span>
                            <span className="font-medium text-foreground truncate">{os.equipamento?.tipo || "-"}</span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            <span className="text-muted-foreground">Finalizada em:</span>
                            <span className="font-medium text-foreground">
                              {new Date(os.finalizedAt!).toLocaleDateString("pt-BR")} às {new Date(os.finalizedAt!).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center gap-4">
                          <div className="text-xs sm:text-sm flex flex-wrap gap-1">
                            <span className="text-muted-foreground">Intervenção:</span>
                            <span className="text-foreground">{os.intervencao.tipo || "-"}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-stretch gap-1.5 sm:gap-2">
                        <Button asChild size="sm" className="flex-1 min-w-[100px] sm:flex-none text-xs sm:text-sm">
                          <Link href={`/os/${os.id}/visualizar`}>
                            <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                            <span className="hidden xs:inline">Ver </span>Detalhes
                          </Link>
                        </Button>
                        {os.status === "fechada" && (
                          <Button asChild variant="outline" size="sm" className="flex-1 min-w-[80px] sm:flex-none bg-transparent text-xs sm:text-sm">
                            <Link href={`/os/${os.id}/etapa/1`}>
                              <Pencil className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                              Reabrir OS
                            </Link>
                          </Button>
                        )}
                        {os.status !== "fechada" && config?.emailHabilitado !== false && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1 min-w-[80px] sm:flex-none bg-transparent text-xs sm:text-sm"
                            onClick={() => handleAbrirEmailModal(os)}
                            disabled={enviandoEmail === os.id || emailModalLoadingId === os.id}
                          >
                            {enviandoEmail === os.id || emailModalLoadingId === os.id ? (
                              <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2 animate-spin" />
                            ) : (
                              <Mail className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                            )}
                            <span className="hidden sm:inline">{enviandoEmail === os.id ? "Enviando..." : "Email"}</span>
                            <span className="sm:hidden">{enviandoEmail === os.id ? "..." : "Email"}</span>
                          </Button>
                        )}
                        {os.status !== "fechada" && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="flex-1 min-w-[80px] sm:flex-none bg-transparent text-xs sm:text-sm"
                            onClick={() => handleBaixar(os)}
                            disabled={baixandoPdf === os.id}
                          >
                            {baixandoPdf === os.id ? (
                              <Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2 animate-spin" />
                            ) : (
                              <Download className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                            )}
                            {baixandoPdf === os.id ? "Gerando..." : "Baixar"}
                          </Button>
                        )}                       
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </main>

      {emailModalOS && (
        <EmailModal
          open={emailModalOpen}
          onOpenChange={(open) => {
            setEmailModalOpen(open)
            if (!open) setEmailModalOS(null)
          }}
          os={emailModalOS}
          onSend={handleEnviarEmailFromModal}
          sending={enviandoEmail === emailModalOS.id}
        />
      )}
    </div>
  )
}
