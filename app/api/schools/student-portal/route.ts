import { NextRequest, NextResponse } from "next/server"
import {
    assertStudentEntityScope,
    requireCapability,
    resolveEffectiveAccess,
} from "@/lib/auth/access-engine"
import { queryBankSuite, withBankSuiteTransaction } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import { getStudentCompanionSnapshot } from "@/lib/banking/school-persona-server"
import { verifyTransactionPin, writeBankAuditLog } from "@/lib/banking/ledger-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, "student.pass.view", { allowStudentSession: true })
    if (ctx instanceof NextResponse) return ctx

    try {
        const sidParam = req.nextUrl.searchParams.get("student_id")
        const requestedStudentId = sidParam ? Number(sidParam) : ctx.effectiveStudentId || undefined

        const scopeErr = assertStudentEntityScope(ctx, requestedStudentId)
        if (scopeErr) return scopeErr

        const snapshot = await getStudentCompanionSnapshot({
            auth: ctx.isStudentSessionOnly
                ? null
                : { ...ctx.auth, userId: ctx.effectiveOwnerUserId, isAdmin: ctx.isEffectiveBankStaff },
            studentId: requestedStudentId,
        })
        return NextResponse.json({
            success: true,
            isStudentSessionOnly: ctx.isStudentSessionOnly,
            activeRole: ctx.activeRole,
            ...snapshot,
        })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 400
        return NextResponse.json({ error: err.message || "Unable to load Student Pocket Portal." }, { status })
    }
}

/**
 * POST /api/schools/student-portal ->
 * 1. action === "pin_login": Student Pass lookup with Admission Number + 4-Digit Student PIN (works even unauthenticated!)
 * 2. action === "self_freeze": Student Emergency "I Lost My Card!" Self-Freeze (strictly FREEZE ONLY; parent/bank must unlock)
 */
export async function POST(req: NextRequest) {
    try {
        await ensureSchoolManagerTables()
        const body = await req.json().catch(() => ({}))
        const action = String(body.action || "pin_login")

        if (action === "pin_login") {
            const admissionNumber = String(body.admission_number || "").trim()
            const studentPin = String(body.student_pin || "").trim()
            if (!admissionNumber || !/^\d{4}$/.test(studentPin)) {
                return NextResponse.json({ error: "Valid Admission Number and 4-digit Student PIN are required." }, { status: 400 })
            }
            const ctx = await resolveEffectiveAccess(req, { allowStudentSession: true })
            const snapshot = await getStudentCompanionSnapshot({
                auth: ctx && !ctx.isStudentSessionOnly ? ctx.auth : null,
                admissionNumber,
                studentPin,
            })
            return NextResponse.json({ success: true, pinVerified: true, ...snapshot })
        }

        if (action === "self_freeze") {
            const ctx = await requireCapability(req, "student.card.self_freeze", { allowStudentSession: true })
            if (ctx instanceof NextResponse) return ctx

            const studentId = Number(body.student_id || ctx.effectiveStudentId)
            if (!studentId) return NextResponse.json({ error: "student_id is required." }, { status: 400 })

            const scopeErr = assertStudentEntityScope(ctx, studentId)
            if (scopeErr) return scopeErr

            const stuRes = await queryBankSuite(
                `SELECT id, first_name, last_name, pocket_account_id, parent_user_id, pin_hash, pin_salt FROM public.bs_school_students WHERE id = $1 LIMIT 1`,
                [studentId]
            )
            const stu = stuRes.rows[0]
            if (!stu) return NextResponse.json({ error: "Student profile not found." }, { status: 404 })

            if (body.student_pin && stu.pin_hash && stu.pin_salt) {
                const ok = verifyTransactionPin(String(body.student_pin), stu.pin_hash, stu.pin_salt)
                if (!ok) return NextResponse.json({ error: "Incorrect 4-digit Student PIN." }, { status: 400 })
            } else if (
                !ctx.isEffectiveBankStaff &&
                !ctx.isStudentSessionOnly &&
                ctx.activeRole !== "student" &&
                String(stu.parent_user_id) !== String(ctx.effectiveOwnerUserId)
            ) {
                return NextResponse.json({ error: "Enter your 4-digit Student PIN to emergency-freeze this card." }, { status: 403 })
            }

            await withBankSuiteTransaction(async (client) => {
                await client.query(`UPDATE public.bs_school_students SET is_frozen = TRUE, updated_at = NOW() WHERE id = $1`, [stu.id])
                await client.query(`UPDATE public.accounts SET is_frozen = TRUE, updated_at = NOW() WHERE id = $1`, [stu.pocket_account_id])
            })

            await writeBankAuditLog({
                actorId: ctx.realUserId,
                actorEmail: ctx.realEmail,
                actorRole: ctx.activeRole,
                action: "school.student.emergency_self_freeze",
                entityType: "school_student",
                entityId: stu.id,
                ipAddress: ctx.ipAddress,
            })

            return NextResponse.json({
                success: true,
                frozen: true,
                message: `${stu.first_name}'s pocket card has been emergency-frozen. Ask your parent or school/bank to unfreeze once safe.`,
            })
        }

        return NextResponse.json({ error: "Unsupported action." }, { status: 400 })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Student portal action failed." }, { status: 400 })
    }
}
