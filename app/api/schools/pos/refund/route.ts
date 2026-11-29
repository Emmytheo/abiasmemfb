import { NextRequest, NextResponse } from "next/server"
import {
    assertSchoolEntityScope,
    assertShopEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { refundCampusPosSale } from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "shop.pos.refund")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))
        const schoolTxId = Number(body.school_tx_id || body.transaction_id)
        if (!schoolTxId) return NextResponse.json({ error: "school_tx_id is required." }, { status: 400 })

        // Verify the sale belongs to the caller's shop / school scope
        const txCheck = await queryBankSuite(
            `SELECT school_id, shop_id FROM public.bs_school_transactions WHERE id = $1 LIMIT 1`,
            [schoolTxId]
        )
        const txRow = txCheck.rows[0]
        if (!txRow) return NextResponse.json({ error: "POS transaction not found." }, { status: 404 })

        const shopErr = assertShopEntityScope(ctx, txRow.shop_id)
        if (shopErr) return shopErr
        const schoolErr = assertSchoolEntityScope(ctx, txRow.school_id)
        if (schoolErr) return schoolErr

        const refund = await refundCampusPosSale({
            schoolTxId,
            reason: body.reason,
            actorId: ctx.realUserId,
            actorEmail: ctx.activeProfile.email || ctx.realEmail,
            ipAddress: ctx.ipAddress,
        })
        return NextResponse.json({ success: true, refund })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "POS refund failed." }, { status: 400 })
    }
}
