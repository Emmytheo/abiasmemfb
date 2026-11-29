import { NextRequest, NextResponse } from "next/server"
import { requireCapability } from "@/lib/auth/access-engine"
import { fundStudentPocketMoney } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "parent.pocket.fund")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))

        // Supports either single-child funding OR bulk family disbursement array
        if (Array.isArray(body.allocations) && body.allocations.length > 0) {
            const results: any[] = []
            const errors: any[] = []
            for (const alloc of body.allocations) {
                const amtKobo =
                    alloc.amount_naira !== undefined
                        ? Math.round(Number(alloc.amount_naira) * 100)
                        : Math.round(Number(alloc.amount_kobo || 0))
                if (amtKobo <= 0) continue
                try {
                    const r = await fundStudentPocketMoney({
                        studentId: Number(alloc.student_id || alloc.studentId),
                        sourceAccountId: body.source_account_id ? Number(body.source_account_id) : undefined,
                        amountKobo: amtKobo,
                        narration: alloc.narration || body.narration || "Family Allowance Disbursement",
                        txType: body.tx_type === "allowance_auto" ? "allowance_auto" : "pocket_fund",
                        actorUserId: ctx.effectiveOwnerUserId,
                        actorEmail: ctx.realEmail,
                        isAdmin: ctx.isEffectiveBankStaff,
                        ipAddress: ctx.ipAddress,
                    })
                    results.push(r)
                } catch (e: any) {
                    errors.push({ studentId: alloc.student_id, error: e.message })
                }
            }
            if (results.length === 0 && errors.length > 0) {
                return NextResponse.json({ error: errors[0].error, errors }, { status: 400 })
            }
            return NextResponse.json({ success: true, bulk: true, fundedCount: results.length, results, errors })
        }

        const amountKobo =
            body.amount_naira !== undefined
                ? Math.round(Number(body.amount_naira) * 100)
                : Math.round(Number(body.amount_kobo || 0))

        const result = await fundStudentPocketMoney({
            studentId: Number(body.student_id || body.studentId),
            sourceAccountId: body.source_account_id ? Number(body.source_account_id) : undefined,
            amountKobo,
            narration: body.narration,
            txType: body.tx_type === "allowance_auto" ? "allowance_auto" : "pocket_fund",
            actorUserId: ctx.effectiveOwnerUserId,
            actorEmail: ctx.realEmail,
            isAdmin: ctx.isEffectiveBankStaff,
            ipAddress: ctx.ipAddress,
        })

        return NextResponse.json({ success: true, ...result })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 400
        console.error("[POST /api/schools/pocket/fund]", err)
        return NextResponse.json({ error: err.message || "Pocket money top-up failed." }, { status })
    }
}
