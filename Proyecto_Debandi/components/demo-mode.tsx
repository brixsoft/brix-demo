"use client"

/**
 * DEMO: instala la API simulada apenas carga el bundle (antes de que cualquier
 * componente haga fetch) y muestra una franja con los usuarios de prueba.
 */
import { useState } from "react"
import { installDemoApi, resetDemo } from "@/lib/demo/mock-api"

installDemoApi()

// Poner en true para volver a mostrar el botón "DEMO · usuarios de prueba".
const MOSTRAR_BOTON_DEMO = false

export default function DemoMode() {
  const [abierto, setAbierto] = useState(false)

  if (!MOSTRAR_BOTON_DEMO) return null

  const reiniciar = () => {
    resetDemo()
    ;["auth_user", "impersonation_state", "vendedor_session", "vendedor_name", "jwtToken", "jwtRefreshToken"].forEach((k) =>
      localStorage.removeItem(k)
    )
    window.location.href = "/"
  }

  return (
    <div className="fixed bottom-3 left-3 z-[9999] text-xs">
      {abierto ? (
        <div className="w-72 rounded-lg border bg-white p-3 text-slate-700 shadow-lg dark:bg-slate-900 dark:text-slate-200">
          <div className="mb-2 flex items-center justify-between">
            <strong>Modo demo: datos ficticios</strong>
            <button onClick={() => setAbierto(false)} className="px-1 text-slate-400 hover:text-slate-700" aria-label="Cerrar">
              ✕
            </button>
          </div>
          <p className="mb-1">Usuarios Brix (clave <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">Brix123*</code>):</p>
          <ul className="mb-2 space-y-1">
            <li>Cliente: <code>brix@demo.com</code></li>
            <li>Vendedor: <code>Brix</code></li>
          </ul>
          <p className="mb-1">Resto de usuarios, clave: <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">demo123</code></p>
          <ul className="mb-3 space-y-1">
            <li>Cliente: <code>cliente@demo.local</code></li>
            <li>Vendedor: <code>vendedor</code></li>
            <li>Gerente: <code>gerente</code></li>
            <li>Imágenes: usuario <code>admin</code></li>
          </ul>
          <p className="mb-3 text-slate-500">Los cambios (carrito, pedidos, favoritos) quedan solo en este navegador.</p>
          <button onClick={reiniciar} className="w-full rounded bg-slate-800 px-2 py-1.5 text-white hover:bg-slate-700">
            Reiniciar datos de la demo
          </button>
        </div>
      ) : (
        <button
          onClick={() => setAbierto(true)}
          className="rounded-full bg-amber-500 px-3 py-1.5 font-semibold text-white shadow-lg hover:bg-amber-600"
        >
          DEMO · usuarios de prueba
        </button>
      )}
    </div>
  )
}
