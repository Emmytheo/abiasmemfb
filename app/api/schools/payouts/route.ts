import { NextRequest, NextResponse } from "next/server"
import {
    assertSchoolEntityScope,
    assertShopEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { executeSchoolOrShopPayout } from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    try {
        const body = await req.json().catch(() => ({}))
        const entityType = body.entity_type === "shop" ? "shop" : "school"

        const requiredCap = entityType === "shop" ? "shop.payout.withdraw" : "school.bursary.payout"
        const ctx = await requireCapability(req, requiredCap)
        if (ctx instanceof NextResponse) return ctx

        const schoolId = Number(body.school_id || ctx.effectiveSchoolId)
        const shopId = body.shop_id ? Number(body.shop_id) : ctx.effectiveShopId || undefined

        if (entityType === "shop") {
            const shopErr = assertShopEntityScope(ctx, shopId)
            if (shopErr) return shopErr
        } else {
            const schoolErr = assertSchoolEntityScope(ctx, schoolId)
            if (schoolErr) return schoolErr
        }

        const amountKobo =
            Math.round(Number(body.amount_naira || 0) * 100) ||
            Math.round(Number(body.amount_kobo || 0))

        const payout = await executeSchoolOrShopPayout({
            entityType,
            schoolId,
            shopId,
            amountKobo,
            destinationBank: String(body.destination_bank || "AbiaSME MFB").trim(),
            destinationAccount: String(body.destination_account || "").trim(),
            destinationName: String(body.destination_name || "").trim(),
            narration: body.narration,
            requestedByName: ctx.activeProfile.displayName || ctx.realFullName,
            requestedByEmail: ctx.activeProfile.email || ctx.realEmail,
            actorId: ctx.realUserId,
            ipAddress: ctx.ipAddress,
        })
        return NextResponse.json({ success: true, payout })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Settlement payout failed." }, { status: 400 })
    }
}
