"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Home, FileText, Users, History, Moon, Sun, LogOut, User, Menu, BookOpen, Mail, Shield, Inbox, MessageCircle, Bell, Phone, Pencil, Check, X, PenLine } from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import { useAuth } from "@/components/auth-provider"
import { useState } from "react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { AssinaturaDialog } from "@/components/assinatura-dialog"


export function AppHeader() {
  const { theme, setTheme } = useTheme()
  const { usuario, logout, config, setEmailHabilitado, updateNotificacoes, updatePerfil } = useAuth()
  const pathname = usePathname()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [isEditingPerfil, setIsEditingPerfil] = useState(false)
  const [editEmail, setEditEmail] = useState("")
  const [editTelefone, setEditTelefone] = useState("")
  const [savingPerfil, setSavingPerfil] = useState(false)
  const [assinaturaOpen, setAssinaturaOpen] = useState(false)

  const startEditingPerfil = () => {
    setEditEmail(usuario?.email || "")
    setEditTelefone(usuario?.telefone || "")
    setIsEditingPerfil(true)
  }

  const cancelEditingPerfil = () => {
    setIsEditingPerfil(false)
    setEditEmail("")
    setEditTelefone("")
  }

  const savePerfil = async () => {
    setSavingPerfil(true)
    const success = await updatePerfil(editEmail, editTelefone)
    setSavingPerfil(false)
    if (success) {
      setIsEditingPerfil(false)
    }
  }

  if (pathname === "/login" || pathname === "/setup" || pathname.startsWith("/cliente/") || pathname === "/cliente" || pathname === "/registro") {
    return null
  }

  if (!usuario) {
    return null
  }

  const navItems = [
    { href: "/", label: "Início", icon: Home },
    { href: "/solicitacoes", label: "Solicitações", icon: Inbox },
    { href: "/clientes", label: "Clientes", icon: Users },
    { href: "/os/rascunhos", label: "Rascunhos", icon: FileText },
    { href: "/historico", label: "Histórico", icon: History },
  ]

  return (
    <header className="border-b bg-card shadow-sm sticky top-0 z-50">
      <div className="container mx-auto px-4 py-3">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <Link href="/" className="flex items-center gap-2 hover:opacity-80">
            <img src="/favicon.png" alt="logo" className="h-5 w-5 md:h-6 md:w-6 text-primary" />           
            <div>
              <h1 className="text-base md:text-xl font-semibold text-foreground">Medical Spin OS</h1>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-2">
            {navItems.map((item) => (
              <Button
                key={item.href}
                asChild
                variant="ghost"
                size="sm"
                className={pathname === item.href ? "bg-accent" : ""}
              >
                <Link href={item.href}>
                  <item.icon className="h-4 w-4 mr-2" />
                  {item.label}
                </Link>
              </Button>
            ))}

            {usuario.cargo === "admin" && (
              <Button
                asChild
                variant="ghost"
                size="sm"
                className={pathname === "/admin" ? "bg-accent ml-2" : "ml-2"}
              >
                <Link href="/admin">
                  <Shield className="h-4 w-4" />
                </Link>
              </Button>
            )}

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="ml-2"
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="ml-2 bg-transparent">
                  <User className="h-4 w-4 mr-2" />
                  {usuario.nome.split(" ")[0]}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel>
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span>{usuario.nome}</span>
                      <div className="flex items-center gap-1">
                        <Badge
                          variant={usuario.cargo === "admin" ? "default" : "secondary"}
                          className={usuario.cargo === "admin" ? "bg-blue-600" : ""}
                        >
                          {usuario.cargo === "admin" ? "Admin" : "Técnico"}
                        </Badge>
                        {!isEditingPerfil && (
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={startEditingPerfil}>
                            <Pencil className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    </div>
                    {isEditingPerfil ? (
                      <div className="space-y-2 mt-2">
                        <div className="flex items-center gap-2">
                          <Mail className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                          <Input 
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            placeholder="Email"
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                          <Input 
                            value={editTelefone}
                            onChange={(e) => setEditTelefone(e.target.value)}
                            placeholder="Telefone"
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-1 mt-2">
                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={cancelEditingPerfil} disabled={savingPerfil}>
                            <X className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-green-600" onClick={savePerfil} disabled={savingPerfil}>
                            <Check className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Mail className="h-3 w-3" />
                          <span>{usuario.email}</span>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Phone className="h-3 w-3" />
                          <span>{usuario.telefone || "Não informado"}</span>
                        </div>
                      </div>
                    )}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {/* Notificações pessoais para admin e técnico */}
                <div className="px-2 py-2">
                  <div className="flex items-center gap-2 mb-2">
                    <Bell className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">Minhas Notificações</span>
                  </div>
                  <div className="space-y-2 pl-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-sm">Email</span>
                      </div>
                      <Checkbox
                        checked={usuario.notifEmail ?? false}
                        onCheckedChange={(checked) => updateNotificacoes(!!checked, usuario.notifWhatsapp ?? false)}
                        className="h-4 w-4"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />
                        <span className="text-sm">WhatsApp</span>
                      </div>
                      <Checkbox
                        checked={usuario.notifWhatsapp ?? false}
                        onCheckedChange={(checked) => updateNotificacoes(usuario.notifEmail ?? false, !!checked)}
                        className="h-4 w-4"
                      />
                    </div>
                  </div>
                </div>
                <DropdownMenuSeparator />
                {usuario.cargo === "admin" && (
                  <>
                    <div className="px-2 py-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Mail className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm">Envio de Email</span>
                        </div>
                        <Checkbox
                          checked={config?.emailHabilitado ?? true}
                          onCheckedChange={(checked) => setEmailHabilitado(!!checked)}
                          className="h-4 w-4"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {config?.emailHabilitado ? "Habilitado para todos" : "Desabilitado para todos"}
                      </p>
                    </div>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuItem onSelect={() => setAssinaturaOpen(true)} className="cursor-pointer">
                  <PenLine className="h-4 w-4 mr-2" />
                  Assinatura
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="cursor-pointer">
                  <Link href="/ajuda">
                    <BookOpen className="h-4 w-4 mr-2" />
                    Ajuda
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={logout} className="text-red-600 cursor-pointer">
                  <LogOut className="h-4 w-4 mr-2" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </nav>

          {/* Mobile Navigation */}
          <div className="flex md:hidden items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </Button>

            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="sm">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-64">
                <SheetHeader>
                  <SheetTitle>Menu</SheetTitle>
                </SheetHeader>
                <div className="flex flex-col gap-4 mt-6">
                  {/* User Info */}
                  <div className="border-b pb-4">
                    <div className="flex items-center gap-2 mb-2">
                      <User className="h-5 w-5 text-muted-foreground" />
                      <div className="flex flex-col flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{usuario.nome}</span>
                          <div className="flex items-center gap-1">
                            <Badge
                              variant={usuario.cargo === "admin" ? "default" : "secondary"}
                              className={usuario.cargo === "admin" ? "bg-blue-600" : ""}
                            >
                              {usuario.cargo === "admin" ? "Admin" : "Técnico"}
                            </Badge>
                            {!isEditingPerfil && (
                              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={startEditingPerfil}>
                                <Pencil className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                        {isEditingPerfil ? (
                          <div className="space-y-2 mt-2">
                            <div className="flex items-center gap-2">
                              <Mail className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                              <Input 
                                value={editEmail}
                                onChange={(e) => setEditEmail(e.target.value)}
                                placeholder="Email"
                                className="h-7 text-xs"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <Phone className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                              <Input 
                                value={editTelefone}
                                onChange={(e) => setEditTelefone(e.target.value)}
                                placeholder="Telefone"
                                className="h-7 text-xs"
                              />
                            </div>
                            <div className="flex justify-end gap-1 mt-2">
                              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={cancelEditingPerfil} disabled={savingPerfil}>
                                <X className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-6 w-6 text-green-600" onClick={savePerfil} disabled={savingPerfil}>
                                <Check className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <Mail className="h-3 w-3" />
                              <span>{usuario.email}</span>
                            </div>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <Phone className="h-3 w-3" />
                              <span>{usuario.telefone || "Não informado"}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Notificações pessoais mobile */}
                    <div className="mt-3 p-2 bg-muted rounded-md">
                      <div className="flex items-center gap-2 mb-2">
                        <Bell className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm font-medium">Minhas Notificações</span>
                      </div>
                      <div className="space-y-2 pl-6">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-sm">Email</span>
                          </div>
                          <Checkbox
                            checked={usuario.notifEmail ?? false}
                            onCheckedChange={(checked) => updateNotificacoes(!!checked, usuario.notifWhatsapp ?? false)}
                            className="h-4 w-4"
                          />
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-sm">WhatsApp</span>
                          </div>
                          <Checkbox
                            checked={usuario.notifWhatsapp ?? false}
                            onCheckedChange={(checked) => updateNotificacoes(usuario.notifEmail ?? false, !!checked)}
                            className="h-4 w-4"
                          />
                        </div>
                      </div>
                    </div>
                    {usuario.cargo === "admin" && (
                      <div className="mt-3 p-2 bg-muted rounded-md">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <Mail className="h-4 w-4 text-muted-foreground" />
                            <span className="text-sm">Envio de Email</span>
                          </div>
                          <Checkbox
                            checked={config?.emailHabilitado ?? true}
                            onCheckedChange={(checked) => setEmailHabilitado(!!checked)}
                            className="h-4 w-4"
                          />

                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                          {config?.emailHabilitado ? "Habilitado" : "Desabilitado"}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Navigation Links */}
                  <nav className="flex flex-col gap-2">
                    {navItems.map((item) => (
                      <Button
                        key={item.href}
                        asChild
                        variant={pathname === item.href ? "secondary" : "ghost"}
                        className="justify-start"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <Link href={item.href}>
                          <item.icon className="h-4 w-4 mr-2" />
                          {item.label}
                        </Link>
                      </Button>
                    ))}
                    <Button
                      variant="ghost"
                      className="justify-start"
                      onClick={() => {
                        setMobileMenuOpen(false)
                        setAssinaturaOpen(true)
                      }}
                    >
                      <PenLine className="h-4 w-4 mr-2" />
                      Assinatura
                    </Button>
                    <Button
                      asChild
                      variant={pathname === "/ajuda" ? "secondary" : "ghost"}
                      className="justify-start"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <Link href="/ajuda">
                        <BookOpen className="h-4 w-4 mr-2" />
                        Ajuda
                      </Link>
                    </Button>
                    {usuario.cargo === "admin" && (
                      <Button
                        asChild
                        variant={pathname === "/admin" ? "secondary" : "ghost"}
                        className="justify-start"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <Link href="/admin">
                          <Shield className="h-4 w-4 mr-2" />
                          Administração
                        </Link>
                      </Button>
                    )}
                  </nav>

                  {/* Logout */}
                  <Button
                    variant="ghost"
                    className="justify-start text-red-600 mt-auto"
                    onClick={() => {
                      setMobileMenuOpen(false)
                      logout()
                    }}
                  >
                    <LogOut className="h-4 w-4 mr-2" />
                    Sair
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
      <AssinaturaDialog open={assinaturaOpen} onOpenChange={setAssinaturaOpen} />
    </header>
  )
}
