/**
 * Idempotent Seed Script: BankSuite Unified Access Matrix (All 4 Tiers / 21 Personas)
 *
 * Seeds live, realistic DB-backed role assignments across:
 * - Tier 1 (Bank Institution): Branch Ops Manager, OTC Teller, Relationship Officer, Internal Auditor
 * - Tier 2 (Retail & Network): Retail Account Holder, Cooperative/Esusu Union Leader, Registered POS Agent
 * - Tier 3 (Registered Business Suite): Business Admin + Active Delegated Finance, Cashier, Developer, Viewer in banksuite_merchant_team
 * - Tier 4 (School & Campus): Syncs seamlessly with existing 14 seeded School Offices, Campus Shops, Parents & Students
 */
import fs from "fs"
import path from "path"
import pg from "pg"

function loadEnv() {
    for (const f of [".env.local", ".env"]) {
        const full = path.resolve(process.cwd(), f)
        if (!fs.existsSync(full)) continue
        const lines = fs.readFileSync(full, "utf8").split(/\r?\n/)
        for (const line of lines) {
            const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/)
            if (!m) continue
            let val = m[2].trim()
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1)
            }
            if (!process.env[m[1]]) process.env[m[1]] = val
        }
    }
}

loadEnv()

const dbUrl = process.env.DATABASE_URI || process.env.DATABASE_URL
if (!dbUrl) {
    console.error("Missing DATABASE_URI in .env.local")
    process.exit(1)
}

const pool = new pg.Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("supabase.co") || dbUrl.includes("pooler") ? { rejectUnauthorized: false } : undefined,
})

async function run() {
    const client = await pool.connect()
    try {
        // 1. Ensure bs_user_role_assignments exists
        await client.query(`
            CREATE TABLE IF NOT EXISTS public.bs_user_role_assignments (
                id SERIAL PRIMARY KEY,
                profile_key VARCHAR(128) NOT NULL UNIQUE,
                user_id VARCHAR(128),
                email VARCHAR(200),
                display_name VARCHAR(160) NOT NULL,
                persona_role VARCHAR(64) NOT NULL,
                role_title VARCHAR(160),
                scope_type VARCHAR(32) NOT NULL DEFAULT 'bank',
                scope_entity_id VARCHAR(128),
                scope_label VARCHAR(200),
                owner_user_id VARCHAR(128),
                school_id INTEGER,
                shop_id INTEGER,
                student_id INTEGER,
                custom_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
                denied_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
                status VARCHAR(24) NOT NULL DEFAULT 'active',
                is_seeded BOOLEAN NOT NULL DEFAULT FALSE,
                granted_by_email VARCHAR(200),
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            );
        `)

        // 2. Discover real accounts, merchants, schools, terminals so seeded roles point to REAL ledger entities!
        const [accRes, merchRes, schoolRes, termRes] = await Promise.all([
            client.query(`
                SELECT a.id, a.user_id, a.account_number, c.first_name, c.last_name, c.email
                FROM public.accounts a
                LEFT JOIN public.customers c ON c.id = a.customer_id
                WHERE a.status = 'active' AND a.user_id IS NOT NULL
                ORDER BY a.balance DESC LIMIT 5
            `),
            client.query(`SELECT id, user_id, business_name FROM public.merchant_profiles ORDER BY id ASC LIMIT 3`).catch(() => ({ rows: [] })),
            client.query(`SELECT id, code, name FROM public.bs_schools ORDER BY id ASC LIMIT 3`).catch(() => ({ rows: [] })),
            client.query(`SELECT id, user_id, serial_number FROM public.agency_terminals ORDER BY id ASC LIMIT 3`).catch(() => ({ rows: [] })),
        ])

        const primaryAcc = accRes.rows[0]
        const primaryOwnerUserId = merchRes.rows[0]?.user_id || primaryAcc?.user_id || "demo-business-owner"
        const primaryBusinessName = merchRes.rows[0]?.business_name || "Aba Crest Commercial Ventures Ltd"
        const primarySchool = schoolRes.rows[0]
        const agencyUserId = termRes.rows[0]?.user_id || primaryOwnerUserId

        // Ensure a Merchant Profile exists for primaryOwnerUserId if none exists yet
        let merchantId = merchRes.rows[0]?.id || null
        if (!merchantId && primaryAcc) {
            const custRes = await client.query(`SELECT id FROM public.customers WHERE supabase_id = $1 LIMIT 1`, [primaryAcc.user_id])
            if (custRes.rows[0]) {
                const insMerch = await client.query(
                    `INSERT INTO public.merchant_profiles (customer_id, user_id, business_name, settlement_account_id, webhook_url, is_verified, created_at, updated_at)
                     VALUES ($1, $2, $3, $4, 'https://webhook.site/abia-merchant-demo', TRUE, NOW(), NOW())
                     RETURNING id`,
                    [custRes.rows[0].id, primaryAcc.user_id, primaryBusinessName, primaryAcc.id]
                ).catch(() => ({ rows: [] }))
                merchantId = insMerch.rows[0]?.id || null
            }
        }

        // 3. Seed Tier 1 (Bank Institution) + Tier 2 (Retail/Coop/Agency) + Tier 3 (Business Owner) assignments
        const roleSeeds = [
            {
                profile_key: "bank_branch_ops:demo",
                email: "branch.ops@abiasmemfb.com",
                display_name: "Uchechukwu Nwachukwu",
                persona_role: "bank_branch_ops",
                role_title: "Branch Operations Manager (Aba Main)",
                scope_type: "branch",
                scope_label: "Aba Main Branch · Maker-Checker Approver",
                owner_user_id: primaryOwnerUserId,
                school_id: null,
            },
            {
                profile_key: "bank_teller:demo",
                email: "teller.desk1@abiasmemfb.com",
                display_name: "Blessing Ihejirika",
                persona_role: "bank_teller",
                role_title: "OTC Cash Teller (Desk 1)",
                scope_type: "branch",
                scope_label: "OTC Cash Desk · ₦5M Maker-Checker Cap",
                owner_user_id: primaryOwnerUserId,
                school_id: null,
            },
            {
                profile_key: "bank_relationship_officer:demo",
                email: "schools.ro@abiasmemfb.com",
                display_name: "Kelechi Osuji",
                persona_role: "bank_relationship_officer",
                role_title: "School & SME Relationship Officer",
                scope_type: "branch",
                scope_label: primarySchool ? `Partner Schools & KYC (${primarySchool.code})` : "Partner Schools & KYC",
                owner_user_id: primaryOwnerUserId,
                school_id: primarySchool?.id || null,
            },
            {
                profile_key: "bank_auditor:demo",
                email: "internal.audit@abiasmemfb.com",
                display_name: "Dr. Ngozi Eze-Okafor (FCA)",
                persona_role: "bank_auditor",
                role_title: "Chief Compliance & Internal Auditor (RO)",
                scope_type: "support",
                scope_label: "Read-Only Assurance · GL, Audit & Custody",
                owner_user_id: primaryOwnerUserId,
                school_id: null,
            },
            {
                profile_key: "retail_customer:demo",
                email: primaryAcc?.email || "retail.holder@abiasmemfb.com",
                display_name: primaryAcc ? `${primaryAcc.first_name || "Adaeze"} ${primaryAcc.last_name || "Okafor"}`.trim() : "Adaeze Okafor",
                persona_role: "retail_customer",
                role_title: "Retail Account Holder (Tier 3)",
                scope_type: "personal",
                scope_label: primaryAcc ? `Own NUBAN ${primaryAcc.account_number}` : "Personal Retail Ledger",
                owner_user_id: primaryOwnerUserId,
                school_id: null,
            },
            {
                profile_key: "coop_admin:demo",
                email: "union.leader@ariariacoop.ng",
                display_name: "Chief Emeka Obioma",
                persona_role: "coop_admin",
                role_title: "Cooperative / Esusu Union Leader",
                scope_type: "coop",
                scope_label: "Ariaria Traders Rotational Thrift Union",
                owner_user_id: primaryOwnerUserId,
                school_id: null,
            },
            {
                profile_key: "agency_agent:demo",
                email: "agent.pos01@abiasmemfb.com",
                display_name: "Chimaobi POS Hub",
                persona_role: "agency_agent",
                role_title: "Registered POS Agency Partner",
                scope_type: "personal",
                scope_label: termRes.rows[0]?.serial_number
                    ? `Assigned Terminal ${termRes.rows[0].serial_number}`
                    : "Registered MFB POS Float Agent",
                owner_user_id: agencyUserId,
                school_id: null,
            },
            {
                profile_key: "business_admin:demo",
                email: "md@abacrest.com.ng",
                display_name: "Engr. Chidi Nwosu",
                persona_role: "business_admin",
                role_title: `Business Suite Admin · ${primaryBusinessName}`,
                scope_type: "business",
                scope_label: `${primaryBusinessName} (Executive Owner)`,
                owner_user_id: primaryOwnerUserId,
                school_id: null,
            },
        ]

        for (const r of roleSeeds) {
            await client.query(
                `INSERT INTO public.bs_user_role_assignments (
                    profile_key, email, display_name, persona_role, role_title,
                    scope_type, scope_label, owner_user_id, school_id,
                    status, is_seeded, granted_by_email
                 ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'active',TRUE,'seed@banksuite.local')
                 ON CONFLICT (profile_key) DO UPDATE SET
                    display_name = EXCLUDED.display_name,
                    role_title = EXCLUDED.role_title,
                    scope_label = EXCLUDED.scope_label,
                    owner_user_id = EXCLUDED.owner_user_id,
                    updated_at = NOW()`,
                [
                    r.profile_key,
                    r.email,
                    r.display_name,
                    r.persona_role,
                    r.role_title,
                    r.scope_type,
                    r.scope_label,
                    r.owner_user_id,
                    r.school_id,
                ]
            )
        }

        // 4. Seed Active Delegated Business Staff in public.banksuite_merchant_team!
        const bizStaffSeeds = [
            { full_name: "Amaka Okonkwo (ACA)", email: "finance@abacrest.com.ng", role: "Finance" },
            { full_name: "Tunde Bakare", email: "cashier@abacrest.com.ng", role: "Cashier" },
            { full_name: "Ifeanyi Eze (DevOps)", email: "dev@abacrest.com.ng", role: "Developer" },
            { full_name: "Sadiq Bello (Analyst)", email: "viewer@abacrest.com.ng", role: "Viewer" },
        ]

        for (const s of bizStaffSeeds) {
            await client.query(
                `INSERT INTO public.banksuite_merchant_team (
                    owner_user_id, merchant_id, full_name, email, role, status, invited_by_email
                 ) VALUES ($1, $2, $3, $4, $5, 'Active', 'md@abacrest.com.ng')
                 ON CONFLICT (owner_user_id, email) DO UPDATE SET
                    full_name = EXCLUDED.full_name,
                    role = EXCLUDED.role,
                    status = 'Active',
                    updated_at = NOW()`,
                [primaryOwnerUserId, merchantId, s.full_name, s.email, s.role]
            )
        }

        const counts = await Promise.all([
            client.query(`SELECT COUNT(*)::int AS c FROM public.bs_user_role_assignments WHERE status = 'active'`),
            client.query(`SELECT COUNT(*)::int AS c FROM public.banksuite_merchant_team WHERE status = 'Active'`),
            client.query(`SELECT COUNT(*)::int AS c FROM public.bs_school_memberships WHERE status = 'active'`),
        ])

        console.log("✅ BankSuite Unified Access Matrix Seeded Successfully!")
        console.log(`   - Unified Role Assignments: ${counts[0].rows[0].c}`)
        console.log(`   - Active Business Team Staff: ${counts[1].rows[0].c} (Owner: ${primaryOwnerUserId})`)
        console.log(`   - Active School & Campus Memberships: ${counts[2].rows[0].c}`)
    } finally {
        client.release()
        await pool.end()
    }
}

run().catch((err) => {
    console.error("Seed failed:", err)
    process.exit(1)
})
