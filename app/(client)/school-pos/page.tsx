"use client"

import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BankPageHeader } from "@/components/banking/page-header"
import { CapabilityGate } from "@/components/access/CapabilityGate"
import { CampusPosTerminal } from "@/components/banking/school-manager/CampusPosTerminal"

export default function ClientCampusPosPage() {
    return (
        <CapabilityGate require="shop.pos.charge" title="Campus POS Terminal Restricted to Authorized Shop Operators">
            <div className="w-full min-w-0 space-y-6">
                <BankPageHeader
                    badge="Campus Vendor POS Terminal"
                    livePill="Contactless Student Billing"
                    liveTone="emerald"
                    title="Campus Shop POS Terminal"
                    subtitle="Tap a student's NFC Smart Card, Wristband, RFID Tag, or scan their signed QR pass to bill feeding, snack, and school supply purchases straight from their pocket sub-account."
                    actions={
                        <Button size="sm" variant="outline" asChild className="h-9 whitespace-nowrap shrink-0 font-bold">
                            <Link href="/campus-vendor">
                                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Vendor Hub
                            </Link>
                        </Button>
                    }
                />
                <CampusPosTerminal />
            </div>
        </CapabilityGate>
    )
}
