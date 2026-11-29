"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
    Check,
    ChevronsUpDown,
    ShieldCheck,
    SlidersHorizontal,
    RotateCcw,
    Loader2,
} from "lucide-react"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuItem, SidebarMenuButton } from "@/components/ui/sidebar"
import { useScope, type Scope } from "@/context/scope-context"

const SCOPE_ACCENTS: Record<string, { dot: string; badge: string }> = {
    personal: { dot: "bg-emerald-500", badge: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" },
    school_office: { dot: "bg-teal-500", badge: "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20" },
    campus_vendor: { dot: "bg-amber-500", badge: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" },
    student: { dot: "bg-pink-500", badge: "bg-pink-500/10 text-pink-600 dark:text-pink-400 border-pink-500/20" },
    business: { dot: "bg-violet-500", badge: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20" },
    coop: { dot: "bg-orange-500", badge: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/20" },
    global: { dot: "bg-indigo-500", badge: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20" },
    branch: { dot: "bg-sky-500", badge: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20" },
    support: { dot: "bg-slate-500", badge: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20" },
}

const TIER_LABELS: Record<string, string> = {
    bank: "Bank Institution Roles",
    retail_network: "Retail, Coop & POS Agency",
    business: "Registered Business Suite",
    school_campus: "School, Shops, Parent & Student",
}

export function ScopeSelector({ role = "client" }: { role?: "client" | "admin" }) {
    const router = useRouter()
    const {
        activeScopeId,
        activeScope,
        scopes,
        accessContext,
        switchProfile,
        resetToPrimaryRole,
    } = useScope()
    const [switchingKey, setSwitchingKey] = React.useState<string | null>(null)

    const accent = SCOPE_ACCENTS[activeScope.type] || SCOPE_ACCENTS.global
    const realProfiles = scopes.filter((s) => !s.isSimulated)
    const simulatedProfiles = scopes.filter((s) => s.isSimulated)

    const groupedSimulated = React.useMemo(() => {
        const groups: Record<string, Scope[]> = {}
        for (const s of simulatedProfiles) {
            const key = s.tier || "school_campus"
            if (!groups[key]) groups[key] = []
            groups[key].push(s)
        }
        return groups
    }, [simulatedProfiles])

    const handleSelect = async (scope: Scope) => {
        setSwitchingKey(scope.id)
        try {
            const res = await switchProfile(scope.id)
            if (res.ok) {
                const targetHref = res.defaultHref || scope.defaultHref
                if (targetHref) {
                    router.push(targetHref)
                }
                router.refresh()
            }
        } finally {
            setSwitchingKey(null)
        }
    }

    const handleReset = async () => {
        setSwitchingKey("__reset__")
        try {
            const href = await resetToPrimaryRole()
            router.push(href || "/dashboard")
            router.refresh()
        } finally {
            setSwitchingKey(null)
        }
    }

    return (
        <SidebarMenu>
            <SidebarMenuItem>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <SidebarMenuButton
                            size="lg"
                            className={`data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground border rounded-xl shadow-sm mb-3 bg-card/90 hover:border-primary/40 transition-all ${
                                activeScope.isSimulated
                                    ? "border-amber-500/60 bg-amber-500/5"
                                    : "border-border/80"
                            }`}
                        >
                            <div className={`relative flex aspect-square size-8 items-center justify-center rounded-lg border shrink-0 ${accent.badge}`}>
                                {switchingKey ? (
                                    <Loader2 className="size-4 animate-spin" />
                                ) : (
                                    <activeScope.icon className="size-4" />
                                )}
                                <span
                                    className={`absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-card ${
                                        activeScope.isSimulated ? "bg-amber-500" : accent.dot
                                    }`}
                                />
                            </div>
                            <div className="grid flex-1 text-left text-sm leading-tight min-w-0">
                                <span className="truncate font-black text-xs">
                                    {activeScope.name}
                                </span>
                                <span className="truncate text-[11px] text-muted-foreground">
                                    {activeScope.isSimulated ? "Enforced Simulation · " : ""}
                                    {activeScope.description}
                                </span>
                            </div>
                            <ChevronsUpDown className="ml-auto size-4 text-muted-foreground shrink-0" />
                        </SidebarMenuButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        className="w-[--radix-dropdown-menu-trigger-width] min-w-72 max-w-[340px] max-h-[75vh] overflow-y-auto rounded-2xl p-1.5 shadow-2xl"
                        align="start"
                        side="bottom"
                        sideOffset={6}
                    >
                        <DropdownMenuLabel className="flex items-center justify-between text-[10px] text-muted-foreground uppercase tracking-[0.14em] font-black px-2.5 py-1.5">
                            <span>{role === "admin" ? "My Bank Identities" : "My Authorized Workspaces"}</span>
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                <ShieldCheck className="size-3" /> RBAC
                            </span>
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />

                        {realProfiles.map((scope) => {
                            const scAccent = SCOPE_ACCENTS[scope.type] || SCOPE_ACCENTS.global
                            const isSelected = activeScopeId === scope.id
                            return (
                                <DropdownMenuItem
                                    key={scope.id}
                                    onClick={() => handleSelect(scope)}
                                    className={`gap-3 p-2.5 rounded-xl cursor-pointer transition-colors ${
                                        isSelected ? "bg-primary/10" : ""
                                    }`}
                                >
                                    <div className={`flex size-8 items-center justify-center rounded-lg border shrink-0 ${scAccent.badge}`}>
                                        <scope.icon className="size-4" />
                                    </div>
                                    <div className="flex flex-col flex-1 min-w-0">
                                        <span className="font-bold text-xs truncate">{scope.name}</span>
                                        <span className="text-[11px] text-muted-foreground truncate">{scope.description}</span>
                                    </div>
                                    {isSelected && <Check className="size-4 text-primary ml-auto shrink-0" />}
                                </DropdownMenuItem>
                            )
                        })}

                        {accessContext?.isSimulated && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onClick={handleReset}
                                    className="gap-2.5 p-2.5 rounded-xl cursor-pointer bg-amber-500/10 text-amber-800 dark:text-amber-300 font-black text-xs"
                                >
                                    <RotateCcw className="size-4 shrink-0" />
                                    <span>Exit Simulation → Bank Superadmin</span>
                                </DropdownMenuItem>
                            </>
                        )}

                        {accessContext?.realUser.isRealSuperadmin && simulatedProfiles.length > 0 && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuLabel className="text-[10px] text-amber-700 dark:text-amber-400 uppercase tracking-[0.14em] font-black px-2.5 pt-2 pb-1">
                                    Live Enforced Persona Switcher
                                </DropdownMenuLabel>
                                {(["bank", "business", "retail_network", "school_campus"] as const).map((tierKey) => {
                                    const list = groupedSimulated[tierKey]
                                    if (!list || list.length === 0) return null
                                    return (
                                        <React.Fragment key={tierKey}>
                                            <div className="px-2.5 pt-1.5 pb-0.5 text-[10px] font-bold text-muted-foreground/80">
                                                {TIER_LABELS[tierKey]}
                                            </div>
                                            {list.map((scope) => {
                                                const scAccent = SCOPE_ACCENTS[scope.type] || SCOPE_ACCENTS.global
                                                const isSelected = activeScopeId === scope.id
                                                return (
                                                    <DropdownMenuItem
                                                        key={scope.id}
                                                        onClick={() => handleSelect(scope)}
                                                        className={`gap-2.5 px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                                                            isSelected ? "bg-amber-500/15" : ""
                                                        }`}
                                                    >
                                                        <div className={`flex size-7 items-center justify-center rounded-lg border shrink-0 ${scAccent.badge}`}>
                                                            <scope.icon className="size-3.5" />
                                                        </div>
                                                        <div className="flex flex-col flex-1 min-w-0">
                                                            <span className="font-bold text-[11px] truncate">{scope.name}</span>
                                                            <span className="text-[10px] text-muted-foreground truncate">{scope.description}</span>
                                                        </div>
                                                        {isSelected && <Check className="size-3.5 text-amber-600 ml-auto shrink-0" />}
                                                    </DropdownMenuItem>
                                                )
                                            })}
                                        </React.Fragment>
                                    )
                                })}
                            </>
                        )}

                        {accessContext?.realUser.isRealBankStaff && (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onClick={() => router.push("/dashboard/access-matrix")}
                                    className="gap-2.5 p-2.5 rounded-xl cursor-pointer text-primary font-bold text-xs"
                                >
                                    <SlidersHorizontal className="size-4 shrink-0" />
                                    <span>Open Full Access Matrix & RBAC</span>
                                </DropdownMenuItem>
                            </>
                        )}
                    </DropdownMenuContent>
                </DropdownMenu>
            </SidebarMenuItem>
        </SidebarMenu>
    )
}
