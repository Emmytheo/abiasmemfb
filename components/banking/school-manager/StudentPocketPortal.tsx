"use client"

import * as React from "react"
import {
    GraduationCap,
    ShieldAlert,
    Lock,
    CheckCircle2,
    XCircle,
    RefreshCw,
    KeyRound,
    Sparkles,
    HeartPulse,
    Store,
    Wallet,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { BankPageHeader } from "@/components/banking/page-header"
import { StudentNfcCard, formatNaira } from "@/components/banking/school-manager/StudentNfcCard"
import { SchoolPersonaBar } from "@/components/banking/school-manager/SchoolPersonaBar"
import { SchoolModal } from "@/components/banking/school-manager/SchoolModal"
import { toast } from "sonner"

const CAMPUS_CATEGORIES = [
    { id: "feeding", label: "Dining Hall & Meals", emoji: "🍛" },
    { id: "snacks", label: "Snacks & Tuckshop", emoji: "🥧" },
    { id: "supplies", label: "Bookshop & Supplies", emoji: "📚" },
    { id: "uniforms", label: "Uniform Depot", emoji: "👔" },
    { id: "medical", label: "Campus Sickbay", emoji: "🩹" },
]

export function StudentPocketPortal() {
    const [loading, setLoading] = React.useState(true)
    const [requiresKioskSignIn, setRequiresKioskSignIn] = React.useState(false)
    const [data, setData] = React.useState<any>(null)
    const [selectedStudentId, setSelectedStudentId] = React.useState<string>("")
    const [showPinLogin, setShowPinLogin] = React.useState(false)
    const [admInput, setAdmInput] = React.useState("AMIA/2026/1041")
    const [pinInput, setPinInput] = React.useState("")
    const [busy, setBusy] = React.useState(false)
    const [showFreezeConfirm, setShowFreezeConfirm] = React.useState(false)

    const loadStudent = React.useCallback(async (sid?: string) => {
        setLoading(true)
        try {
            const url = sid
                ? `/api/schools/student-portal?student_id=${encodeURIComponent(sid)}`
                : "/api/schools/student-portal"
            const res = await fetch(url, { cache: "no-store" })
            const json = await res.json()
            if (res.status === 401) {
                setRequiresKioskSignIn(true)
                setData(null)
                return
            }
            if (!res.ok) throw new Error(json.error || "Unable to load Student Pocket Pass")
            setRequiresKioskSignIn(false)
            setData(json)
            if (json.student?.id) setSelectedStudentId(String(json.student.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setLoading(false)
        }
    }, [])

    React.useEffect(() => {
        loadStudent()
    }, [loadStudent])

    const handlePinLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        setBusy(true)
        try {
            if (requiresKioskSignIn) {
                const sessRes = await fetch("/api/schools/student-portal/session", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        admission_number: admInput,
                        student_pin: pinInput,
                    }),
                })
                const sessJson = await sessRes.json()
                if (!sessRes.ok) throw new Error(sessJson.error || "Student Pass sign-in failed")
                setPinInput("")
                setShowPinLogin(false)
                toast.success(`Signed in as ${sessJson.student.fullName}!`)
                await loadStudent()
                return
            }

            const res = await fetch("/api/schools/student-portal", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "pin_login",
                    admission_number: admInput,
                    student_pin: pinInput,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            setData(json)
            if (json.student?.id) setSelectedStudentId(String(json.student.id))
            setShowPinLogin(false)
            setPinInput("")
            toast.success(`Welcome back, ${json.student.firstName}!`)
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(false)
        }
    }

    const handleStudentSignOut = async () => {
        setBusy(true)
        try {
            await fetch("/api/schools/student-portal/session", { method: "DELETE" })
            setData(null)
            setRequiresKioskSignIn(true)
            toast.success("Signed out of Student Pocket Pass.")
        } finally {
            setBusy(false)
        }
    }

    const handleEmergencyFreeze = async () => {
        if (!data?.student?.id) return
        setBusy(true)
        try {
            const res = await fetch("/api/schools/student-portal", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "self_freeze",
                    student_id: data.student.id,
                }),
            })
            const json = await res.json()
            if (!res.ok) throw new Error(json.error)
            toast.success(json.message)
            setShowFreezeConfirm(false)
            await loadStudent(String(data.student.id))
        } catch (err: any) {
            toast.error(err.message)
        } finally {
            setBusy(false)
        }
    }

    const stu = data?.student
    const cred = data?.credential
    const txs: any[] = data?.transactions || []
    const shops: any[] = data?.campusShops || []
    const welfare: any[] = data?.welfareNotes || []
    const selectable: any[] = data?.selectableStudents || []

    const dailyPct = stu
        ? Math.min(100, Math.round((Number(stu.spentTodayKobo || 0) / Math.max(1, Number(stu.dailyLimitKobo || 1))) * 100))
        : 0

    if (!loading && requiresKioskSignIn) {
        return (
            <div className="mx-auto max-w-md my-8 rounded-3xl border border-pink-500/25 bg-card p-6 sm:p-8 shadow-2xl space-y-5">
                <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-600 text-white shadow-lg shadow-pink-600/25 shrink-0">
                        <GraduationCap className="h-6 w-6" />
                    </div>
                    <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-pink-600">
                            Kid-Safe Direct Pass Login
                        </p>
                        <h1 className="text-xl font-black tracking-tight">Student Pocket Sign-In</h1>
                    </div>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                    Sign in directly with your <strong>School Admission Number</strong> and{" "}
                    <strong>4-Digit Student PIN</strong> to view your pocket balance, QR/NFC pass, and campus receipts — no bank account login required.
                </p>
                <form onSubmit={handlePinLogin} className="space-y-4">
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold">School Admission Number</label>
                        <Input
                            value={admInput}
                            onChange={(e) => setAdmInput(e.target.value)}
                            placeholder="e.g. AMIA/2026/1041"
                            required
                            className="h-11 font-mono font-bold"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold">4-Digit Student PIN</label>
                        <Input
                            type="password"
                            maxLength={4}
                            inputMode="numeric"
                            value={pinInput}
                            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                            placeholder="••••"
                            required
                            className="h-11 font-mono text-center text-xl tracking-[0.5em]"
                        />
                    </div>
                    <Button
                        type="submit"
                        disabled={busy || pinInput.length !== 4}
                        className="w-full h-11 font-black bg-pink-600 hover:bg-pink-700 text-white rounded-xl"
                    >
                        {busy ? "Verifying Student Pass..." : "Unlock My Pocket Pass"}
                    </Button>
                </form>
                <div className="rounded-2xl border border-border/70 bg-muted/40 p-3 text-[11px] text-muted-foreground space-y-1">
                    <p className="font-bold text-foreground">Strict Child Isolation Policy:</p>
                    <p>Students can view balance, scan QR pass, and emergency-freeze a lost card. Only parents or bank officers can unfreeze cards, raise limits, or fund pockets.</p>
                    <p className="font-mono text-[10px] pt-1">Demo pass: AMIA/2026/1041 · PIN 1234</p>
                </div>
            </div>
        )
    }

    return (
        <div className="w-full min-w-0 space-y-5">
            {data?.isStudentSessionOnly && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-pink-500/25 bg-pink-500/8 px-4 py-2.5 text-xs">
                    <span className="font-bold text-pink-700 dark:text-pink-300">
                        Signed in via Isolated Student Pass ({stu?.admissionNumber}) · Zero Access to Parent Accounts
                    </span>
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={handleStudentSignOut}
                        disabled={busy}
                        className="h-7 text-[11px] font-bold"
                    >
                        Sign Out Student Pass
                    </Button>
                </div>
            )}
            <BankPageHeader
                badge="Student Pocket Companion · Kid-Safe Pass"
                livePill={stu?.isFrozen ? "Card Frozen" : "Active Campus Pass"}
                liveTone={stu?.isFrozen ? "rose" : "emerald"}
                title={stu ? `Hi, ${stu.firstName}! Your Campus Pocket` : "Student Pocket Companion"}
                subtitle="Check your pocket balance, flip your card to scan your signed QR pass at campus shops, see where your parents allow spending, or freeze a lost card immediately."
                actions={
                    <>
                        {selectable.length > 1 && (
                            <select
                                aria-label="Switch Student Profile"
                                value={selectedStudentId}
                                onChange={(e) => {
                                    setSelectedStudentId(e.target.value)
                                    loadStudent(e.target.value)
                                }}
                                className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-bold max-w-full sm:max-w-[220px] min-w-0"
                            >
                                {selectable.map((s) => (
                                    <option key={s.id} value={String(s.id)}>
                                        {s.first_name} {s.last_name} ({s.class_grade})
                                    </option>
                                ))}
                            </select>
                        )}
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setShowPinLogin(true)}
                            className="h-9 font-bold whitespace-nowrap shrink-0"
                        >
                            <KeyRound className="h-3.5 w-3.5 mr-1.5" /> Student ID + PIN Sign-In
                        </Button>
                    </>
                }
            />

            <SchoolPersonaBar onPersonaChanged={() => loadStudent()} />

            {loading ? (
                <div className="rounded-2xl border bg-card p-12 text-center">
                    <RefreshCw className="h-6 w-6 animate-spin mx-auto text-primary" />
                </div>
            ) : !stu ? (
                <div className="rounded-2xl border bg-card p-10 text-center space-y-3">
                    <GraduationCap className="h-10 w-10 mx-auto text-primary/70" />
                    <h3 className="text-base font-black">Sign In With Your Student Admission ID & 4-Digit PIN</h3>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                        Students can check their pocket money balance and show their digital campus QR pass without accessing their parents&apos; main bank account.
                    </p>
                    <Button onClick={() => setShowPinLogin(true)} className="font-bold">
                        <KeyRound className="h-4 w-4 mr-1.5" /> Student PIN Sign-In
                    </Button>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* LEFT (5 cols): Interactive Holographic Digital Pass + Emergency Lost-Card Freeze */}
                    <div className="lg:col-span-5 space-y-4 min-w-0">
                        <StudentNfcCard
                            data={{
                                studentId: stu.id,
                                fullName: stu.fullName,
                                classGrade: stu.classGrade,
                                houseGroup: stu.houseGroup,
                                admissionNumber: stu.admissionNumber,
                                schoolName: stu.schoolName,
                                schoolCode: stu.schoolCode,
                                schoolAccent: stu.schoolAccent,
                                avatarColor: stu.avatarColor,
                                pocketNuban: stu.pocketNuban,
                                balanceKobo: stu.balanceKobo,
                                isFrozen: stu.isFrozen,
                                credential: cred,
                            }}
                        />

                        {/* Daily Budget Card */}
                        <div className="rounded-2xl border bg-card p-4 shadow-sm space-y-3">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                    <Wallet className="h-3.5 w-3.5 text-primary" /> Today&apos;s Spending Allowance
                                </span>
                                <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                    {formatNaira(stu.remainingDailyKobo)} left
                                </span>
                            </div>
                            <div className="h-2.5 rounded-full bg-muted overflow-hidden">
                                <div
                                    className={`h-full rounded-full transition-all ${dailyPct > 85 ? "bg-rose-500" : "bg-emerald-500"}`}
                                    style={{ width: `${dailyPct}%` }}
                                />
                            </div>
                            <div className="flex justify-between text-[11px] text-muted-foreground">
                                <span>Spent today: <strong className="text-foreground">{formatNaira(stu.spentTodayKobo)}</strong></span>
                                <span>Daily limit: <strong className="text-foreground">{formatNaira(stu.dailyLimitKobo)}</strong></span>
                            </div>
                            <p className="text-[11px] text-muted-foreground pt-1 border-t">
                                Managed by <strong>{stu.parentName}</strong> · Per-tap cap {formatNaira(stu.perTxLimitKobo)} · PIN required above {formatNaira(stu.pinRequiredAboveKobo)}
                            </p>
                        </div>

                        {/* Kid Emergency Self-Freeze */}
                        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 space-y-2.5">
                            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400">
                                <ShieldAlert className="h-4 w-4 shrink-0" />
                                <h4 className="text-xs font-black uppercase tracking-wider">Lost Your NFC Card or Wristband?</h4>
                            </div>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {stu.isFrozen
                                    ? "Your card is already frozen and protected. Tell your parent or the school registrar to unlock or issue a replacement."
                                    : "Freeze your pocket card instantly so nobody can spend your money. Only your parent or the bank can unlock it."}
                            </p>
                            {!stu.isFrozen && (
                                <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => setShowFreezeConfirm(true)}
                                    className="w-full h-9 text-xs font-black whitespace-nowrap shrink-0"
                                >
                                    <Lock className="h-3.5 w-3.5 mr-1.5" /> Freeze My Card Now
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* RIGHT (7 cols): Allowed Shops + Welfare Badges + Recent Purchases */}
                    <div className="lg:col-span-7 space-y-4 min-w-0">
                        {/* Where I Can Spend (Parent-Controlled Read-Only) */}
                        <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-black flex items-center gap-1.5">
                                    <Store className="h-4 w-4 text-primary" /> Campus Shops Allowed by Parent
                                </h3>
                                <Badge variant="outline" className="text-[10px] font-bold">Read-Only Controls</Badge>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {CAMPUS_CATEGORIES.map((cat) => {
                                    const allowed = stu.allowedCategories.includes(cat.id)
                                    return (
                                        <div
                                            key={cat.id}
                                            className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 ${
                                                allowed
                                                    ? "border-emerald-500/30 bg-emerald-500/5"
                                                    : "border-border bg-muted/30 opacity-75"
                                            }`}
                                        >
                                            <span className="text-xs font-bold flex items-center gap-2">
                                                <span className="text-base">{cat.emoji}</span> {cat.label}
                                            </span>
                                            {allowed ? (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 dark:text-emerald-400 uppercase whitespace-nowrap shrink-0">
                                                    <CheckCircle2 className="h-3.5 w-3.5" /> Allowed
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600 dark:text-rose-400 uppercase whitespace-nowrap shrink-0">
                                                    <XCircle className="h-3.5 w-3.5" /> Blocked
                                                </span>
                                            )}
                                        </div>
                                    )
                                })}
                            </div>
                            {shops.length > 0 && (
                                <div className="pt-2 border-t flex flex-wrap gap-1.5">
                                    {shops.map((sh) => (
                                        <span key={sh.id} className="px-2.5 py-1 rounded-full bg-muted text-[11px] font-semibold">
                                            {sh.name} · <span className="text-muted-foreground">{sh.location_label}</span>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* School Welfare / Health Alerts */}
                        {welfare.length > 0 && (
                            <div className="rounded-2xl border bg-card p-4 shadow-sm space-y-2">
                                <h3 className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                    <HeartPulse className="h-3.5 w-3.5 text-rose-500" /> School Welfare & Dietary Notes
                                </h3>
                                <div className="space-y-1.5">
                                    {welfare.map((w) => (
                                        <div key={w.id} className="rounded-xl bg-muted/40 border px-3 py-2 text-xs">
                                            <p className="font-bold">{w.message}</p>
                                            <p className="text-[10px] text-muted-foreground mt-0.5">
                                                {w.recorded_by_name} · {new Date(w.created_at).toLocaleDateString()}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* My Pocket History */}
                        <div className="rounded-2xl border bg-card p-4 sm:p-5 shadow-sm space-y-3">
                            <h3 className="text-sm font-black flex items-center gap-1.5">
                                <Sparkles className="h-4 w-4 text-primary" /> My Pocket Money History
                            </h3>
                            {txs.length === 0 ? (
                                <p className="text-xs text-muted-foreground py-6 text-center">No pocket purchases or allowances yet.</p>
                            ) : (
                                <div className="divide-y divide-border/60">
                                    {txs.map((tx) => {
                                        const isOut = tx.tx_type === "pos_purchase"
                                        return (
                                            <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-xs font-bold truncate">
                                                        {tx.shop_name || (tx.tx_type === "pocket_fund" ? "Allowance from Parent" : tx.tx_type)}
                                                    </p>
                                                    <p className="text-[11px] text-muted-foreground truncate">
                                                        {tx.item_summary || tx.narration}
                                                    </p>
                                                    <p className="text-[10px] text-muted-foreground font-mono">
                                                        {new Date(tx.created_at).toLocaleString()}
                                                    </p>
                                                </div>
                                                <span className={`text-xs sm:text-sm font-black tabular-nums shrink-0 ${isOut ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                                    {isOut ? "-" : "+"}
                                                    {formatNaira(tx.amount_kobo)}
                                                </span>
                                            </div>
                                        )
                                    })}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Student ID + 4-Digit PIN Sign-In Modal */}
            {showPinLogin && (
                <SchoolModal
                    title="Student Campus Pass Sign-In"
                    subtitle="Enter your Admission Number and 4-digit Student PIN (demo PIN: 1234)."
                    onClose={() => setShowPinLogin(false)}
                    maxWidth="md"
                >
                    <form onSubmit={handlePinLogin} className="space-y-3">
                        <div>
                            <label className="text-xs font-bold">Student Admission Number *</label>
                            <Input
                                required
                                value={admInput}
                                onChange={(e) => setAdmInput(e.target.value)}
                                placeholder="e.g. AMIA/2026/1041"
                                className="mt-1 h-10 text-xs font-mono uppercase"
                            />
                        </div>
                        <div>
                            <label className="text-xs font-bold">4-Digit Student PIN *</label>
                            <Input
                                required
                                type="password"
                                inputMode="numeric"
                                maxLength={4}
                                value={pinInput}
                                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                                placeholder="••••"
                                className="mt-1 h-11 text-center text-lg font-black tracking-[0.6em]"
                            />
                        </div>
                        <div className="flex justify-end gap-2 pt-1">
                            <Button type="button" variant="outline" onClick={() => setShowPinLogin(false)}>Cancel</Button>
                            <Button type="submit" disabled={busy || pinInput.length !== 4}>
                                {busy ? "Checking..." : "Open My Pocket Pass"}
                            </Button>
                        </div>
                    </form>
                </SchoolModal>
            )}

            {/* Emergency Self-Freeze Confirmation Modal */}
            {showFreezeConfirm && stu && (
                <SchoolModal
                    title="Emergency Freeze Pocket Card?"
                    subtitle="This immediately blocks all contactless NFC/RFID/QR spending on your card until your parent or the school unlocks it."
                    onClose={() => setShowFreezeConfirm(false)}
                    maxWidth="md"
                >
                    <div className="space-y-4">
                        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-700 dark:text-rose-300 font-semibold">
                            Card to freeze: <strong>{stu.fullName} ({stu.admissionNumber})</strong> · Pocket NUBAN {stu.pocketNuban}
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => setShowFreezeConfirm(false)}>Keep Active</Button>
                            <Button type="button" variant="destructive" disabled={busy} onClick={handleEmergencyFreeze}>
                                {busy ? "Freezing..." : "Yes, Freeze Card Now"}
                            </Button>
                        </div>
                    </div>
                </SchoolModal>
            )}
        </div>
    )
}
