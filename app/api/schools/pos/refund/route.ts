import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import {
    refundCampusPosSale,
    resolveUserSchoolPersonas,
} from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const { activePersona, personas } = await resolveUserSchoolPersonas(auth)
        const allowed = ["bank_superadmin", "bank_staff", "school_principal", "shop_owner"]
        if (!auth.isAdmin && !personas.some((p) => allowed.includes(p.officeRole))) {
            return NextResponse.json({ error: "Forbidden: Shop Owner or Bank Officer privileges required for POS refunds." }, { status: 403 })
        }
        if (activePersona?.officeRole === "shop_cashier") {
            return NextResponse.json({ error: "Cashiers cannot issue refunds; switch to Shop Owner or Bank Staff." }, { status: 403 })
        }

        const body = await req.json().catch(() => ({}))
        const schoolTxId = Number(body.school_tx_id || body.transaction_id)
        if (!schoolTxId) return NextResponse.json({ error: "school_tx_id is required." }, { status: 400 })

        const refund = await refundCampusPosSale({
            schoolTxId,
            reason: body.reason,
            actorId: auth.userId,
            actorEmail: auth.email,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, refund })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "POS refund failed." }, { status: 400 })
    }
}
