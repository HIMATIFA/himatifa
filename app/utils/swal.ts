import Swal from 'sweetalert2'

export type SwalToastType = 'success' | 'info' | 'error' | 'warning'

const Toast = Swal.mixin({
    toast: true,
    position: 'top-end',
    showConfirmButton: false,
    timer: 3200,
    timerProgressBar: true,
    didOpen: (toast) => {
        toast.onmouseenter = Swal.stopTimer
        toast.onmouseleave = Swal.resumeTimer
    },
    customClass: {
        popup: '!rounded-xl !border !border-slate-200 !shadow-lg !text-xs !font-semibold',
        title: '!text-slate-800 !text-xs !font-semibold',
    },
})

/**
 * Menampilkan notifikasi toast SweetAlert2 di pojok kanan atas layar untuk aksi CRUD dashboard.
 */
export function showCrudToast(message: string, type: SwalToastType = 'success') {
    Toast.fire({
        icon: type,
        title: message,
    })
}
