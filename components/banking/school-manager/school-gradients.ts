import type * as React from "react"

export interface SchoolAccentPreset {
    id: string
    label: string
    tailwindKey: string
    gradient: string
}

export const SCHOOL_ACCENT_PRESETS: SchoolAccentPreset[] = [
    {
        id: "emerald",
        label: "Emerald Teal",
        tailwindKey: "from-emerald-600 via-teal-600 to-cyan-700",
        gradient: "linear-gradient(135deg, #059669 0%, #0d9488 52%, #0e7490 100%)",
    },
    {
        id: "navy",
        label: "Naval Indigo",
        tailwindKey: "from-indigo-700 via-blue-700 to-sky-700",
        gradient: "linear-gradient(135deg, #1e1b4b 0%, #1d4ed8 55%, #0369a1 100%)",
    },
    {
        id: "royal-purple",
        label: "Academic Violet",
        tailwindKey: "from-violet-700 via-purple-700 to-fuchsia-700",
        gradient: "linear-gradient(135deg, #5b21b6 0%, #7e22ce 55%, #a21caf 100%)",
    },
    {
        id: "crimson-gold",
        label: "Crimson Crest",
        tailwindKey: "from-rose-700 via-red-700 to-amber-700",
        gradient: "linear-gradient(135deg, #9f1239 0%, #b91c1c 55%, #b45309 100%)",
    },
    {
        id: "obsidian",
        label: "Obsidian Gold",
        tailwindKey: "from-slate-900 via-slate-800 to-emerald-900",
        gradient: "linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #064e3b 100%)",
    },
    {
        id: "ocean",
        label: "Deep Ocean",
        tailwindKey: "from-sky-700 via-cyan-700 to-teal-800",
        gradient: "linear-gradient(135deg, #0369a1 0%, #0e7490 55%, #115e59 100%)",
    },
]

const AVATAR_GRADIENTS: Record<string, string> = {
    emerald: "linear-gradient(135deg, #10b981 0%, #0d9488 100%)",
    indigo: "linear-gradient(135deg, #6366f1 0%, #2563eb 100%)",
    amber: "linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)",
    rose: "linear-gradient(135deg, #f43f5e 0%, #db2777 100%)",
    violet: "linear-gradient(135deg, #8b5cf6 0%, #9333ea 100%)",
    cyan: "linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)",
}

/**
 * Resolves any stored school logo_accent string into an explicit CSS linear-gradient
 * so dynamic DB values are NEVER purged by Tailwind CSS JIT.
 */
export function getSchoolGradientStyle(accent?: string | null): React.CSSProperties {
    const raw = String(accent || "").toLowerCase()
    const exact = SCHOOL_ACCENT_PRESETS.find((p) => p.tailwindKey.toLowerCase() === raw || p.id === raw)
    if (exact) return { backgroundImage: exact.gradient }

    if (raw.includes("indigo") || raw.includes("blue") || raw.includes("navy")) {
        return { backgroundImage: SCHOOL_ACCENT_PRESETS[1].gradient }
    }
    if (raw.includes("violet") || raw.includes("purple") || raw.includes("fuchsia")) {
        return { backgroundImage: SCHOOL_ACCENT_PRESETS[2].gradient }
    }
    if (raw.includes("rose") || raw.includes("red") || raw.includes("amber")) {
        return { backgroundImage: SCHOOL_ACCENT_PRESETS[3].gradient }
    }
    if (raw.includes("slate") || raw.includes("zinc") || raw.includes("black")) {
        return { backgroundImage: SCHOOL_ACCENT_PRESETS[4].gradient }
    }
    if (raw.includes("sky") || raw.includes("cyan")) {
        return { backgroundImage: SCHOOL_ACCENT_PRESETS[5].gradient }
    }
    return { backgroundImage: SCHOOL_ACCENT_PRESETS[0].gradient }
}

/**
 * Resolves any stored student avatar_color string into an explicit CSS linear-gradient.
 */
export function getAvatarGradientStyle(color?: string | null): React.CSSProperties {
    const raw = String(color || "").toLowerCase()
    for (const [key, gradient] of Object.entries(AVATAR_GRADIENTS)) {
        if (raw.includes(key)) return { backgroundImage: gradient }
    }
    return { backgroundImage: AVATAR_GRADIENTS.indigo }
}
