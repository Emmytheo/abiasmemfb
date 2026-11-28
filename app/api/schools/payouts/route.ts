import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import {
    executeSchoolOrShopPayout,
    resolveUserSchoolPersonas,
} from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const { activePersona, personas } = await resolveUserSchoolPersonas(auth)
        const body = await req.json().catch(() => ({}))
        const entityType = body.entity_type === "shop" ? "shop" : "school"

        const allowedRoles =
            entityType === "shop"
                ? ["bank_superadmin", "bank_staff", "shop_owner"]
                : ["bank_superadmin", "bank_staff", "school_principal", "school_bursar"]

        if (!auth.isAdmin && !personas.some((p) => allowedRoles.includes(p.officeRole))) {
            return NextResponse.json({ error: "Forbidden: Insufficient office permissions for settlement withdrawal." }, { status: 403 })
        }
        if (activePersona?.officeRole === "shop_cashier" || activePersona?.officeRole === "school_welfare" || activePersona?.officeRole === "school_registrar") {
            return NextResponse.json({ error: `${activePersona.officeTitle} does not have settlement payout permissions.` }, { status: 403 })
        }

        const amountKobo = Math.round(Number(body.amount_naira || 0) * 100) || Math.round(Number(body.amount_kobo || 0))
        const payout = await executeSchoolOrShopPayout({
            entityType,
            schoolId: Number(body.school_id),
            shopId: body.shop_id ? Number(body.shop_id) : undefined,
            amountKobo,
            destinationBank: String(body.destination_bank || "AbiaSME MFB").trim(),
            destinationAccount: String(body.destination_account || "").trim(),
            destinationName: String(body.destination_name || "").trim(),
            narration: body.narration,
            requestedByName: activePersona?.displayName || auth.fullName,
            requestedByEmail: activePersona?.email || auth.email,
            actorId: auth.userId,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, payout })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Settlement payout failed." }, { status: 400 })
    }
}
