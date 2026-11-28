"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import {
    Building2,
    GraduationCap,
    Store,
    Users,
    ShieldCheck,
    ChevronsUpDown,
    Check,
    Landmark,
    Sparkles,
    Briefcase,
    HeartPulse,
    UserCheck,
    CreditCard,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { toast } from "sonner"

export interface PersonaItem {
    id: number
    personaKey: string
    displayName: string
    email: string | null
    officeRole: string
    officeTitle: string
    schoolId: number | null
    schoolName: string | null
    schoolCode: string | null
    shopId: number | null
    shopName: string | null
    studentId: number | null
    studentName: string | null
    permissions: string[]
    portalHref: string
    groupLabel: string
    isSimulated: boolean
}

const ROLE_ICON: Record<string, any> = {
    bank_superadmin: ShieldCheck,
    bank_staff: Landmark,
    school_principal: Building2,
    school_bursar: Briefcase,
    school_registrar: UserCheck,
    school_welfare: HeartPulse,
    shop_owner: Store,
    shop_cashier: CreditCard,
    parent: Users,
    student: GraduationCap,
}

const ROLE_TONE: Record<string, string> = {
    bank_superadmin: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    bank_staff: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    school_principal: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    school_bursar: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30",
    school_registrar: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
    school_welfare: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    shop_owner: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    shop_cashier: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
    parent: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30",
    student: "bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/30",
}

export function SchoolPersonaBar({
    onPersonaChanged,
}: {
    onPersonaChanged?: (persona: PersonaItem) => void
}) {
    const router = useRouter()
    const [loading, setLoading] = React.useState(true)
    const [activePersona, setActivePersona] = React.useState<PersonaItem | null>(null)
    const [personas, setPersonas] = React.useState<PersonaItem[]>([])
    const [isAdmin, setIsAdmin] = React.useState(false)
    const [open, setOpen] = React.useState(false)
    const [switching, setSwitching] = React.useState<string | null>(null)

    const loadPersonas = React.useCallback(async () => {
        try {
            const res = await fetch("/api/schools/personas", { cache: "no-store" })
            if (!res.ok) return
            const json = await res.json()
            setActivePersona(json.activePersona || null)
            setPersonas(json.personas || [])
            setIsAdmin(Boolean(json.isAdmin))
        } catch {
            // keep silent if unauthenticated
        } finally {
            setLoading(false)
        }
    }, [])

    React.useEffect(() => {
        loadPersonas()
    }, [loadPersonas])

    const grouped = React.useMemo(() => {
        const map = new Map<string, PersonaItem[]>()
        for (const p of personas) {
            const g = p.groupLabel || "Stakeholders"
            if (!map.has(g)) map.set(g, [])
            map.get(g)!.push(p)
        }
        return Array.from(map.entries())
    }, [personas])

    const handleSwitch = async (target: PersonaItem) => {
        setSwitching(target.personaKey)
        try {
            const res = await fetch("/api/schools/personas", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ persona_key: target.personaKey }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error || "Could not switch stakeholder profile")
            setActivePersona(json.activePersona)
            setOpen(false)
            toast.success(`Switched to ${target.displayName} (${target.officeTitle})`)
            onPersonaChanged?.(json.activePersona)
            if (target.portalHref) {
                router.push(target.portalHref)
            }
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setSwitching(null)
        }
    }

    if (loading || personas.length === 0) return null

    const ActiveIcon = ROLE_ICON[activePersona?.officeRole || "parent"] || Users
    const activeTone = ROLE_TONE[activePersona?.officeRole || "parent"] || ROLE_TONE.parent

    return (
        <>
            <div className="rounded-2xl border border-border/80 bg-card/85 backdrop-blur-md px-3.5 py-2.5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`h-9 w-9 rounded-xl border flex items-center justify-center shrink-0 ${activeTone}`}>
                        <ActiveIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                                Active Role Profile
                            </span>
                            <Badge variant="outline" className={`text-[9px] font-black uppercase whitespace-nowrap ${activeTone}`}>
                                {activePersona?.officeTitle || "Stakeholder"}
                            </Badge>
                            {activePersona?.schoolCode && (
                                <span className="text-[10px] font-mono font-bold text-muted-foreground">
                                    · {activePersona.schoolCode}
                                </span>
                            )}
                            {activePersona?.shopName && (
                                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 truncate max-w-[160px]">
                                    · {activePersona.shopName}
                                </span>
                            )}
                        </div>
                        <p className="text-xs font-black truncate">
                            {activePersona?.displayName || "Select Profile"}
                            {activePersona?.email ? (
                                <span className="font-normal text-muted-foreground ml-1.5 hidden sm:inline">
                                    ({activePersona.email})
                                </span>
                            ) : null}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="inline-flex items-center justify-between sm:justify-center gap-2 w-full sm:w-auto h-9 px-3.5 rounded-xl border border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary text-xs font-black transition-all whitespace-nowrap shrink-0"
                    >
                        <span className="inline-flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            Switch Stakeholder ({personas.length})
                        </span>
                        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    </button>
                </div>
            </div>

            {open && (
                <SchoolModal
                    title="Multi-Profile Stakeholder Access Switcher"
                    subtitle={
                        isAdmin
                            ? "Bank Admin Sandbox & Live Ops: switch between Superadmin, Bank Staff, School Management Offices (Principal, Bursar, Registrar, Welfare), Campus Shop Owners/Cashiers, Parents, and Students."
                            : "Switch between your authorized School & Campus Banking roles and workspaces."
                    }
                    onClose={() => setOpen(false)}
                    maxWidth="lg"
                >
                    <div className="space-y-4">
                        {grouped.map(([groupName, items]) => (
                            <div key={groupName} className="space-y-2">
                                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-muted-foreground px-1">
                                    {groupName}
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {items.map((item) => {
                                        const Icon = ROLE_ICON[item.officeRole] || Users
                                        const tone = ROLE_TONE[item.officeRole] || ROLE_TONE.parent
                                        const isCurrent = activePersona?.personaKey === item.personaKey
                                        const isBusy = switching === item.personaKey
                                        return (
                                            <button
                                                key={item.personaKey}
                                                type="button"
                                                disabled={switching !== null}
                                                onClick={() => handleSwitch(item)}
                                                className={`text-left rounded-xl border p-3 transition-all flex items-start gap-2.5 ${
                                                    isCurrent
                                                        ? "border-primary bg-primary/10 ring-1 ring-primary/30"
                                                        : "border-border/80 bg-background/60 hover:border-primary/40 hover:bg-muted/40"
                                                }`}
                                            >
                                                <div className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${tone}`}>
                                                    <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center justify-between gap-1.5">
                                                        <p className="text-xs font-black truncate">{item.displayName}</p>
                                                        {isCurrent && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                                                    </div>
                                                    <p className="text-[11px] font-semibold text-muted-foreground truncate">
                                                        {item.officeTitle}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground/80 truncate mt-0.5">
                                                        {item.shopName
                                                            ? `${item.shopName} (${item.schoolCode || "Campus"})`
                                                            : item.schoolName || "All Partner Schools"}
                                                        {isBusy ? " · Switching..." : ""}
                                                    </p>
                                                </div>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        ))}
                    </div>
                </SchoolModal>
            )}
        </>
    )
}
