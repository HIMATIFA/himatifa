import { redirect } from 'next/navigation'

// Verifikasi LPJ oleh Bendahara memakai modul LPJ Sekretariat (akses diatur layout /sekum/lpj).
export default function BendumLpjRedirectPage() {
    redirect('/sekum/lpj')
}
