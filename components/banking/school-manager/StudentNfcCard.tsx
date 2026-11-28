"use client"

import * as React from "react"
import { motion } from "framer-motion"
import {
    Wifi,
    Lock,
    Unlock,
    QrCode,
    Radio,
    Sparkles,
    RotateCw,
    Copy,
    Check,
    ShieldAlert,
    CreditCard,
    Tag,
    Watch,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import {
    getSchoolGradientStyle,
    getAvatarGradientStyle,
} from "@/components/banking/school-manager/school-gradients"

export interface StudentCardData {
    studentId: number
    fullName: string
    classGrade: string
    houseGroup?: string | null
    admissionNumber: string
    schoolName: string
    schoolCode?: string
    schoolAccent?: string
    avatarColor?: string
    pocketNuban: string
    balanceKobo: number
    dailyLimitKobo?: number
    spentTodayKobo?: number
    isFrozen?: boolean
    credential?: {
        id: number
        credential_type: string
        tag_uid: string
        card_serial: string
        display_label: string
        signed_qr_token: string
        status: string
        tap_count?: number
    } | null
}

/**
 * Deterministic visual QR-style matrix SVG derived from the signed BSCH1 QR token.
 */
export function StudentQrSvg({ token, size = 84 }: { token: string; size?: number }) {
    const cells = 15
    const matrix = React.useMemo(() => {
        let hash = 2166136261
        for (let i = 0; i < token.length; i++) {
            hash ^= token.charCodeAt(i)
            hash = Math.imul(hash, 16777619)
        }
        const grid: boolean[][] = Array.from({ length: cells }, () => Array(cells).fill(false))
        const drawFinder = (ox: number, oy: number) => {
            for (let y = 0; y < 5; y++) {
                for (let x = 0; x < 5; x++) {
                    const edge = x === 0 || y === 0 || x === 4 || y === 4
                    const center = x === 2 && y === 2
                    grid[oy + y][ox + x] = edge || center
                }
            }
        }
        drawFinder(0, 0)
        drawFinder(cells - 5, 0)
        drawFinder(0, cells - 5)

        let seed = Math.abs(hash) || 918273
        for (let y = 0; y < cells; y++) {
            for (let x = 0; x < cells; x++) {
                const inFinder =
                    (x < 6 && y < 6) || (x >= cells - 6 && y < 6) || (x < 6 && y >= cells - 6)
                if (inFinder) continue
                seed = (seed * 1664525 + 1013904223) >>> 0
                grid[y][x] = (seed & 7) < 4
            }
        }
        return grid
    }, [token])

    const unit = size / (cells + 2)

    return (
        <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="rounded-lg bg-white p-1 shadow-inner"
            aria-label="Student Signed QR Badge"
        >
            <rect width={size} height={size} fill="#ffffff" rx={4} />
            {matrix.map((row, y) =>
                row.map((on, x) =>
                    on ? (
                        <rect
                            key={`${x}-${y}`}
                            x={(x + 1) * unit}
                            y={(y + 1) * unit}
                            width={unit}
                            height={unit}
                            rx={0.6}
                            fill="#0f172a"
                        />
                    ) : null
                )
            )}
        </svg>
    )
}

export function formatNaira(kobo: number | string | null | undefined): string {
    const n = Number(kobo || 0) / 100
    return `₦${n.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function StudentNfcCard({
    data,
    compact = false,
    onToggleFreeze,
    onSimulateTap,
    onFundClick,
    busy,
}: {
    data: StudentCardData
    compact?: boolean
    onToggleFreeze?: (nextFrozen: boolean) => void
    onSimulateTap?: (identifier: string) => void
    onFundClick?: () => void
    busy?: boolean
}) {
    const [flipped, setFlipped] = React.useState(false)
    const [copied, setCopied] = React.useState(false)
    const [writingNfc, setWritingNfc] = React.useState(false)

    const initials = data.fullName
        .split(/\s+/)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)

    const cred = data.credential
    const credDisabled = cred && cred.status !== "active"
    const locked = Boolean(data.isFrozen || credDisabled)
    const accent = data.schoolAccent || "from-emerald-600 via-teal-600 to-cyan-700"

    const CredIcon =
        cred?.credential_type === "nfc_wristband"
            ? Watch
            : cred?.credential_type === "rfid_tag"
              ? Tag
              : cred?.credential_type === "qr_badge"
                ? QrCode
                : CreditCard

    const handleCopyUid = () => {
        const val = cred?.tag_uid || data.admissionNumber
        navigator.clipboard?.writeText(val)
        setCopied(true)
        toast.success(`Copied ${val}`)
        setTimeout(() => setCopied(false), 1800)
    }

    const handleWriteWebNfc = async () => {
        if (!cred) return
        const NDEFReaderCtor = (window as any).NDEFReader
        if (!NDEFReaderCtor) {
            navigator.clipboard?.writeText(cred.signed_qr_token)
            toast.info("Web NFC hardware not detected on this browser — signed NDEF payload copied to clipboard for external writer.")
            return
        }
        setWritingNfc(true)
        try {
            const ndef = new NDEFReaderCtor()
            await ndef.write({
                records: [
                    { recordType: "text", data: cred.signed_qr_token },
                    { recordType: "text", data: cred.tag_uid },
                ],
            })
            toast.success(`Successfully programmed physical NFC tag for ${data.fullName}!`)
        } catch (err: any) {
            toast.error(err?.message || "NFC write cancelled or unsupported on this device.")
        } finally {
            setWritingNfc(false)
        }
    }

    return (
        <div className="space-y-2.5 w-full min-w-0">
            <motion.div
                layout
                whileHover={{ y: -2 }}
                style={getSchoolGradientStyle(data.schoolAccent)}
                className={`relative overflow-hidden rounded-2xl text-white shadow-xl border border-white/15 select-none ${
                    compact ? "p-4" : "p-4 sm:p-5"
                }`}
            >
                {/* Ambient holographic sheen */}
                <div className="pointer-events-none absolute -top-20 -right-16 h-52 w-52 rounded-full bg-white/15 blur-3xl" />
                <div className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full bg-black/25 blur-3xl" />
                <div
                    className="pointer-events-none absolute inset-0 opacity-[0.07]"
                    style={{
                        backgroundImage:
                            "radial-gradient(circle at 2px 2px, rgba(255,255,255,0.9) 1px, transparent 0)",
                        backgroundSize: "18px 18px",
                    }}
                />

                {/* Frozen / Revoked Glass Overlay */}
                {locked && (
                    <div className="absolute inset-0 z-20 bg-slate-950/65 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 text-center">
                        <div className="h-10 w-10 rounded-full bg-rose-500/20 border border-rose-400/50 flex items-center justify-center mb-2">
                            <ShieldAlert className="h-5 w-5 text-rose-300" />
                        </div>
                        <p className="text-xs font-black uppercase tracking-widest text-rose-200">
                            {data.isFrozen ? "Pocket Account Frozen" : `Tag ${cred?.status?.toUpperCase()}`}
                        </p>
                        <p className="text-[11px] text-white/75 mt-0.5 max-w-[220px]">
                            Contactless POS taps are blocked until unlocked.
                        </p>
                        {onToggleFreeze && data.isFrozen && (
                            <Button
                                size="sm"
                                variant="secondary"
                                disabled={busy}
                                onClick={() => onToggleFreeze(false)}
                                className="mt-3 h-7 text-xs font-bold whitespace-nowrap shrink-0"
                            >
                                <Unlock className="h-3.5 w-3.5 mr-1.5" /> Unfreeze Card
                            </Button>
                        )}
                    </div>
                )}

                {!flipped ? (
                    <div className="relative z-10 space-y-4">
                        {/* Top row: School crest & Contactless NFC wave */}
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                    <Sparkles className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                                    <span className="text-[10px] font-black uppercase tracking-[0.16em] text-white/90 truncate">
                                        {data.schoolName}
                                    </span>
                                </div>
                                <div className="flex items-center gap-1.5 mt-1">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/25 border border-white/15 text-[10px] font-bold whitespace-nowrap shrink-0">
                                        <CredIcon className="h-3 w-3 text-amber-200" />
                                        {cred?.credential_type === "nfc_wristband"
                                            ? "NFC Wristband"
                                            : cred?.credential_type === "rfid_tag"
                                              ? "RFID Tag"
                                              : cred?.credential_type === "qr_badge"
                                                ? "QR Pass"
                                                : "NFC Smart ID"}
                                    </span>
                                    <span className="text-[10px] font-mono text-white/80 truncate">
                                        {data.admissionNumber}
                                    </span>
                                </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                                <div className="relative flex items-center justify-center h-8 w-8 rounded-full bg-white/15 border border-white/25">
                                    <Wifi className="h-4 w-4 rotate-90 text-white" />
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setFlipped(true)}
                                    title="Flip for Signed QR & Tag UID"
                                    className="h-8 w-8 rounded-full bg-black/25 hover:bg-black/40 border border-white/20 flex items-center justify-center transition-colors"
                                >
                                    <QrCode className="h-3.5 w-3.5 text-white" />
                                </button>
                            </div>
                        </div>

                        {/* Middle row: EMV Gold Chip + Student Identity */}
                        <div className="flex items-center gap-3">
                            {/* Metallic Chip + Avatar */}
                            <div
                                style={getAvatarGradientStyle(data.avatarColor)}
                                className="h-11 w-11 sm:h-12 sm:w-12 rounded-2xl border-2 border-white/40 shadow-lg flex items-center justify-center text-sm sm:text-base font-black shrink-0"
                            >
                                {initials}
                            </div>
                            <div className="min-w-0 flex-1">
                                <p className="text-base sm:text-lg font-black tracking-tight truncate leading-tight">
                                    {data.fullName}
                                </p>
                                <p className="text-[11px] font-semibold text-white/85 truncate">
                                    {data.classGrade}
                                    {data.houseGroup ? ` · ${data.houseGroup}` : ""}
                                </p>
                            </div>
                            {/* Contactless EMV Chip SVG */}
                            <svg width="34" height="26" viewBox="0 0 36 28" className="shrink-0 opacity-90">
                                <rect x="1" y="1" width="34" height="26" rx="5" fill="#f5d061" stroke="#c89b2b" strokeWidth="1.2" />
                                <line x1="12" y1="1" x2="12" y2="27" stroke="#b6871b" strokeWidth="1" />
                                <line x1="24" y1="1" x2="24" y2="27" stroke="#b6871b" strokeWidth="1" />
                                <line x1="1" y1="10" x2="12" y2="10" stroke="#b6871b" strokeWidth="1" />
                                <line x1="24" y1="10" x2="35" y2="10" stroke="#b6871b" strokeWidth="1" />
                                <line x1="1" y1="18" x2="12" y2="18" stroke="#b6871b" strokeWidth="1" />
                                <line x1="24" y1="18" x2="35" y2="18" stroke="#b6871b" strokeWidth="1" />
                            </svg>
                        </div>

                        {/* Bottom row: Pocket Sub-Account Balance + NUBAN + UID */}
                        <div className="pt-2 border-t border-white/15 flex items-end justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-[9px] uppercase tracking-[0.18em] text-white/70 font-bold">
                                    Pocket Sub-Account
                                </p>
                                <p className="text-xl sm:text-2xl font-black tracking-tight tabular-nums leading-tight">
                                    {formatNaira(data.balanceKobo)}
                                </p>
                            </div>
                            <div className="text-right shrink-0">
                                <p className="text-[9px] uppercase tracking-[0.14em] text-white/70 font-bold">
                                    Sub-NUBAN
                                </p>
                                <p className="text-xs font-mono font-bold tracking-wider">
                                    {data.pocketNuban}
                                </p>
                                {cred?.tag_uid && (
                                    <p className="text-[9px] font-mono text-amber-200/90 mt-0.5">
                                        UID {cred.tag_uid}
                                    </p>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    /* Back of card: Signed QR Pass, ISO 14443A UID, Web NFC Writer */
                    <div className="relative z-10 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-black uppercase tracking-[0.16em] text-white/90">
                                Cryptographic Campus Pass
                            </span>
                            <button
                                type="button"
                                onClick={() => setFlipped(false)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/30 hover:bg-black/45 text-[10px] font-bold whitespace-nowrap shrink-0"
                            >
                                <RotateCw className="h-3 w-3" /> Front
                            </button>
                        </div>

                        <div className="flex flex-col xs:flex-row sm:flex-row items-start sm:items-center gap-3.5">
                            <div className="shrink-0">
                                <StudentQrSvg token={cred?.signed_qr_token || data.admissionNumber} size={84} />
                            </div>
                            <div className="min-w-0 w-full flex-1 space-y-1.5 text-xs">
                                <div>
                                    <p className="text-[9px] uppercase tracking-wider text-white/65 font-bold">NFC / RFID Tag UID</p>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                        <code className="text-[11px] font-mono font-bold text-amber-200 break-all">
                                            {cred?.tag_uid || "Not Bound"}
                                        </code>
                                        <button
                                            type="button"
                                            onClick={handleCopyUid}
                                            className="p-1 rounded bg-white/15 hover:bg-white/25 shrink-0"
                                            title="Copy UID"
                                        >
                                            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                        </button>
                                    </div>
                                </div>
                                <div>
                                    <p className="text-[9px] uppercase tracking-wider text-white/65 font-bold">Card Serial</p>
                                    <p className="text-[11px] font-mono font-bold break-all">{cred?.card_serial || "—"}</p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[10px] text-white/80">
                                    <span>Taps: <strong>{cred?.tap_count ?? 0}</strong></span>
                                    <span>·</span>
                                    <span className="uppercase font-bold text-emerald-200">{cred?.status || "active"}</span>
                                </div>
                            </div>
                        </div>

                        <div className="flex flex-wrap gap-2 pt-1">
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={writingNfc || !cred}
                                onClick={handleWriteWebNfc}
                                className="h-7 text-[11px] font-bold bg-white/95 text-slate-900 hover:bg-white whitespace-nowrap shrink-0"
                            >
                                <Radio className="h-3 w-3 mr-1.5" />
                                {writingNfc ? "Hold NFC Tag..." : "Write Web NFC Tag"}
                            </Button>
                            {onSimulateTap && cred && (
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => onSimulateTap(cred.tag_uid)}
                                    className="h-7 text-[11px] font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 whitespace-nowrap shrink-0"
                                >
                                    <Wifi className="h-3 w-3 mr-1.5 rotate-90" /> Simulate Tap
                                </Button>
                            )}
                        </div>
                    </div>
                )}
            </motion.div>

            {/* Quick Action Strip under Card */}
            {(onFundClick || onToggleFreeze || onSimulateTap) && (
                <div className="flex flex-wrap items-center gap-2">
                    {onFundClick && (
                        <Button
                            type="button"
                            size="sm"
                            onClick={onFundClick}
                            className="h-8 text-xs font-bold flex-1 whitespace-nowrap shrink-0"
                        >
                            + Top Up Pocket
                        </Button>
                    )}
                    {onSimulateTap && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => onSimulateTap(cred?.tag_uid || data.admissionNumber)}
                            className="h-8 text-xs font-bold whitespace-nowrap shrink-0"
                        >
                            <Wifi className="h-3.5 w-3.5 mr-1 rotate-90 text-emerald-600" /> Tap POS
                        </Button>
                    )}
                    {onToggleFreeze && (
                        <Button
                            type="button"
                            size="sm"
                            variant={data.isFrozen ? "default" : "outline"}
                            disabled={busy}
                            onClick={() => onToggleFreeze(!data.isFrozen)}
                            className="h-8 text-xs font-bold whitespace-nowrap shrink-0"
                        >
                            {data.isFrozen ? (
                                <>
                                    <Unlock className="h-3.5 w-3.5 mr-1" /> Unfreeze
                                </>
                            ) : (
                                <>
                                    <Lock className="h-3.5 w-3.5 mr-1 text-rose-500" /> Freeze
                                </>
                            )}
                        </Button>
                    )}
                </div>
            )}
        </div>
    )
}
