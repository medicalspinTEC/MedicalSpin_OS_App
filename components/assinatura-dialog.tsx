"use client"

import { useEffect, useRef, useState } from "react"
import { PenLine, Upload, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const MAX_WIDTH = 800 // px; suficiente para impressão e mantém o arquivo leve

/** Lê o PNG, preserva a transparência e reduz para no máximo MAX_WIDTH de largura. */
function prepararPng(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo"))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error("Imagem inválida"))
      img.onload = () => {
        const scale = Math.min(1, MAX_WIDTH / img.naturalWidth)
        const w = Math.max(1, Math.round(img.naturalWidth * scale))
        const h = Math.max(1, Math.round(img.naturalHeight * scale))
        const canvas = document.createElement("canvas")
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext("2d")
        if (!ctx) return reject(new Error("Canvas indisponível"))
        ctx.clearRect(0, 0, w, h) // fundo transparente
        ctx.drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL("image/png"))
      }
      img.src = reader.result as string
    }
    reader.readAsDataURL(file)
  })
}

export function AssinaturaDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [atual, setAtual] = useState<string | null>(null) // salva no servidor
  const [novo, setNovo] = useState<string | null>(null) // escolhida, ainda não salva
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [erro, setErro] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setNovo(null)
    setErro("")
    setLoading(true)
    fetch("/api/auth/assinatura", { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { assinatura: null }))
      .then((d) => setAtual(d.assinatura || null))
      .catch(() => setAtual(null))
      .finally(() => setLoading(false))
  }, [open])

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setErro("")
    if (file.type !== "image/png") {
      setErro("Envie um arquivo PNG (imagem sem fundo).")
      return
    }
    try {
      setNovo(await prepararPng(file))
    } catch (err: any) {
      setErro(err?.message || "Erro ao processar a imagem")
    }
  }

  const salvar = async () => {
    if (!novo) return
    setSaving(true)
    setErro("")
    try {
      const res = await fetch("/api/auth/assinatura", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ assinatura: novo }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d.error || "Erro ao salvar")
      }
      setAtual(novo)
      setNovo(null)
      onOpenChange(false)
    } catch (err: any) {
      setErro(err?.message || "Erro ao salvar")
    } finally {
      setSaving(false)
    }
  }

  const remover = async () => {
    setSaving(true)
    setErro("")
    try {
      const res = await fetch("/api/auth/assinatura", { method: "DELETE", credentials: "include" })
      if (!res.ok) throw new Error("Erro ao remover")
      setAtual(null)
      setNovo(null)
    } catch (err: any) {
      setErro(err?.message || "Erro ao remover")
    } finally {
      setSaving(false)
    }
  }

  const preview = novo || atual

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PenLine className="h-4 w-4" />
            Minha assinatura
          </DialogTitle>
          <DialogDescription>
            Envie sua assinatura em PNG, sem fundo. Ela será usada na seção de assinaturas do PDF das suas OS.
          </DialogDescription>
        </DialogHeader>

        <div
          className="h-40 rounded-md border flex items-center justify-center overflow-hidden"
          style={{ background: "#fff" }}
        >
          {loading ? (
            <span className="text-sm text-neutral-500">Carregando...</span>
          ) : preview ? (
            <img src={preview} alt="Assinatura" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-sm text-neutral-500">Nenhuma assinatura enviada</span>
          )}
        </div>

        {erro && <p className="text-sm text-red-600">{erro}</p>}

        <input ref={inputRef} type="file" accept="image/png" className="hidden" onChange={onFile} />

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            className="text-red-600"
            onClick={remover}
            disabled={saving || loading || !atual}
          >
            <Trash2 className="h-4 w-4 mr-2" />
            Remover
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={saving}>
              <Upload className="h-4 w-4 mr-2" />
              {atual || novo ? "Trocar" : "Enviar PNG"}
            </Button>
            <Button type="button" onClick={salvar} disabled={!novo || saving}>
              {saving ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
