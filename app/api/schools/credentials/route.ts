import { NextRequest, NextResponse } from "next/server"
import {
    assertSchoolEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { queryBankSuite } from "@/lib/banking/db-pool"
import {
    issueStudentCredential,
    updateCredentialStatus,
} from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "school.nfc.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))
        const studentId = Number(body.student_id || body.studentId)
        if (!studentId) return NextResponse.json({ error: "student_id is required." }, { status: 400 })

        const stuRow = await queryBankSuite(`SELECT school_id, parent_user_id FROM public.bs_school_students WHERE id = $1 LIMIT 1`, [studentId])
        if (!stuRow.rows[0]) return NextResponse.json({ error: "Student not found." }, { status: 404 })
        const scopeErr = assertSchoolEntityScope(ctx, stuRow.rows[0].school_id)
        if (scopeErr) return scopeErr

        const canActAcrossParents = ctx.isEffectiveBankStaff || ctx.activeRole === "school_registrar" || ctx.activeRole === "school_principal"

        const cred = await issueStudentCredential({
            studentId,
            credentialType: body.credential_type || "nfc_card",
            tagUid: body.tag_uid || body.tagUid,
            displayLabel: body.display_label || body.displayLabel,
            revokeExistingSameType: Boolean(body.revoke_existing_same_type),
            actorUserId: ctx.effectiveOwnerUserId,
            actorEmail: ctx.realEmail,
            isAdmin: canActAcrossParents,
            ipAddress: ctx.ipAddress,
        })
        return NextResponse.json({ success: true, credential: cred }, { status: 201 })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 400
        console.error("[POST /api/schools/credentials]", err)
        return NextResponse.json({ error: err.message || "Failed to issue student NFC/tag credential." }, { status })
    }
}

export async function PATCH(req: NextRequest) {
    const ctx = await requireCapability(req, "school.nfc.manage")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))
        const credentialId = Number(body.credential_id || body.credentialId)
        const status = body.status
        if (!credentialId || !["active", "frozen", "lost", "revoked"].includes(status)) {
            return NextResponse.json({ error: "Valid credential_id and status are required." }, { status: 400 })
        }

        const credCheck = await queryBankSuite(
            `SELECT s.school_id FROM public.bs_student_credentials c JOIN public.bs_school_students s ON s.id = c.student_id WHERE c.id = $1 LIMIT 1`,
            [credentialId]
        )
        if (credCheck.rows[0]) {
            const scopeErr = assertSchoolEntityScope(ctx, credCheck.rows[0].school_id)
            if (scopeErr) return scopeErr
        }

        const canActAcrossParents = ctx.isEffectiveBankStaff || ctx.activeRole === "school_registrar" || ctx.activeRole === "school_principal"

        const credential = await updateCredentialStatus({
            credentialId,
            status,
            actorUserId: ctx.effectiveOwnerUserId,
            actorEmail: ctx.realEmail,
            isAdmin: canActAcrossParents,
            ipAddress: ctx.ipAddress,
        })
        return NextResponse.json({ success: true, credential })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 400
        console.error("[PATCH /api/schools/credentials]", err)
        return NextResponse.json({ error: err.message || "Failed to update credential." }, { status })
    }
}
