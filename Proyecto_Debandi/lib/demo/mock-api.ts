/**
 * DEMO: "backend" simulado dentro del front.
 *
 * Reemplaza todas las llamadas a NEXT_PUBLIC_API_URL por respuestas armadas con
 * datos ficticios (lib/demo/data.json, exportados con el mismo formato que la API
 * real). Los cambios (carrito, favoritos, pedidos, etc.) se guardan en el
 * localStorage del navegador. No hay ningún servidor detrás.
 */
import seed from "./data.json"

type Json = any
type Row = Record<string, any>

const STORAGE_KEY = "demo_db_v1"
const CLAVE_DEMO = "demo123"
const MUTABLES = [
  "articulos", "novedades", "clientes", "registros", "favoritos", "carrito", "pedidos",
] as const

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
const S: Record<string, any> = JSON.parse(JSON.stringify(seed))
const claves: Record<string, string> = {} // cli_codi -> clave cambiada en la demo
/** Clave propia de un usuario (ej. Brix); el resto usa CLAVE_DEMO */
const claveDe = (tipo: "cli" | "ven", id: any): string =>
  (tipo === "cli" ? claves[id] : undefined) || S.clavesIniciales?.[`${tipo}:${id}`] || CLAVE_DEMO

function load() {
  if (typeof window === "undefined") return
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const saved = JSON.parse(raw)
    if (saved.exportDate !== S.exportDate) return // datos nuevos: descartar lo guardado
    for (const t of MUTABLES) if (Array.isArray(saved[t])) S[t] = saved[t]
    Object.assign(claves, saved.claves || {})
  } catch {
    /* ignorar */
  }
}
function save() {
  if (typeof window === "undefined") return
  const out: Row = { exportDate: S.exportDate, claves }
  for (const t of MUTABLES) out[t] = S[t]
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(out))
  } catch {
    /* sin espacio: seguir en memoria */
  }
}
load()

/** Vuelve los datos de la demo al estado inicial */
export function resetDemo() {
  if (typeof window !== "undefined") localStorage.removeItem(STORAGE_KEY)
}

const nextId = (rows: Row[], key: string) => rows.reduce((m, r) => Math.max(m, Number(r[key]) || 0), 0) + 1
const nowIso = () => new Date().toISOString().slice(0, 23)
const today = () => new Date().toISOString().slice(0, 10)
const dec = (n: number) => (Math.round(n * 100) / 100).toFixed(2)
const num = (v: any) => (v === null || v === undefined || v === "" ? 0 : Number(v))
const fmtDT = (d = new Date()) =>
  `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ` +
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`

const art = (id: any) => S.articulos.find((a: Row) => a.art_codi === Number(id))
const cli = (id: any) => S.clientes.find((c: Row) => c.cli_codi === Number(id))
const ven = (id: any) => S.vendedores.find((v: Row) => v.ven_codi === Number(id))
const rubDeSru = (sru: any) => S.subrubros.find((s: Row) => s.sru_codi === Number(sru))?.rub_codi

// ---------------------------------------------------------------------------
// JWT falso (formato válido xxx.yyy.zzz, vence en 2100)
// ---------------------------------------------------------------------------
const b64 = (o: any) =>
  btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")
function jwt(payload: Row, type = "access") {
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({
    token_type: type, exp: 4102444800, iat: Math.floor(Date.now() / 1000), jti: Math.random().toString(36).slice(2), ...payload,
  })}.demo`
}
function claims(headers: Headers): Row | null {
  const h = headers.get("Authorization") || ""
  if (!h.startsWith("Bearer ")) return null
  try {
    const p = h.slice(7).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    return JSON.parse(decodeURIComponent(escape(atob(p))))
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Utilidades tipo DRF
// ---------------------------------------------------------------------------
const json = (data: Json, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } })
const notFound = () => json({ detail: "No encontrado." }, 404)
const truthy = (v: string | null) => v !== null && ["true", "1", "True"].includes(v)
const boolParam = (q: URLSearchParams, k: string) => (q.has(k) ? truthy(q.get(k)) : undefined)
const inList = (q: URLSearchParams, k: string) =>
  q.get(k) ? q.get(k)!.split(",").filter(Boolean).map(Number) : null
const norm = (s: any) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

function search(rows: Row[], q: URLSearchParams, fields: string[]) {
  const s = (q.get("search") || "").trim()
  if (!s) return rows
  const terms = s.split(/\s+/).map(norm)
  return rows.filter((r) => terms.every((t) => fields.some((f) => norm(r[f]).includes(t))))
}
function order(rows: Row[], q: URLSearchParams, def?: string) {
  const o = q.get("ordering") || def
  if (!o) return rows
  const keys = o.split(",")
  return [...rows].sort((a, b) => {
    for (const k of keys) {
      const desc = k.startsWith("-")
      const f = desc ? k.slice(1) : k
      let x = a[f], y = b[f]
      if (!isNaN(Number(x)) && !isNaN(Number(y)) && x !== null && y !== null && x !== "" && y !== "") { x = Number(x); y = Number(y) }
      else { x = norm(x); y = norm(y) }
      if (x < y) return desc ? 1 : -1
      if (x > y) return desc ? -1 : 1
    }
    return 0
  })
}
function paginate(rows: Row[], q: URLSearchParams, url: URL) {
  const size = Math.min(Math.max(Number(q.get("page_size")) || 20, 1), 100)
  const page = Math.max(Number(q.get("page")) || 1, 1)
  const pages = Math.max(Math.ceil(rows.length / size), 1)
  if (page > pages && rows.length) return json({ detail: "Página inválida." }, 404)
  const link = (p: number) => {
    const u = new URL(url.toString())
    u.searchParams.set("page", String(p))
    return u.toString()
  }
  return json({
    count: rows.length,
    next: page < pages ? link(page + 1) : null,
    previous: page > 1 ? link(page - 1) : null,
    results: rows.slice((page - 1) * size, page * size),
  })
}

async function readBody(init: RequestInit | undefined, req?: Request): Promise<Row> {
  const body: any = init?.body ?? (req ? await req.clone().text().catch(() => "") : undefined)
  if (!body) return {}
  if (typeof body === "string") {
    try { return JSON.parse(body) } catch { return Object.fromEntries(new URLSearchParams(body)) }
  }
  if (typeof FormData !== "undefined" && body instanceof FormData) {
    const out: Row = {}
    body.forEach((v, k) => {
      if (typeof v !== "string") {
        out[k] = URL.createObjectURL(v) // imagen subida: solo visible en esta sesión
        out[`__file_${k}`] = true
      } else if (k in out) {
        out[k] = ([] as any[]).concat(out[k], v)
      } else out[k] = v
    })
    return out
  }
  return {}
}
const coerce = (v: any) => (v === "true" ? true : v === "false" ? false : v)

// ---------------------------------------------------------------------------
// "Serializers" de las tablas que cambian
// ---------------------------------------------------------------------------
function carritoRow(c: Row): Row {
  const a = art(c.art_codi) || {}
  const precio = num(c.carr_pfin) || num(a.art_pfin)
  return {
    carr_codi: c.carr_codi, cli_codi: c.cli_codi, ven_codi: c.ven_codi ?? null, art_codi: c.art_codi,
    art_nomb: a.art_nomb, art_desc: a.art_desc, art_pnet: a.art_pnet, art_pfin: a.art_pfin,
    art_tiva: a.art_tiva, art_stk: a.art_stk, art_img: a.art_img1_url ?? null,
    mar_nomb: a.mar_nomb, rub_nomb: a.rub_nomb ?? null, sru_nomb: a.sru_nomb ?? null,
    carr_cant: c.carr_cant, carr_pnet: c.carr_pnet ?? null, carr_pfin: c.carr_pfin ?? null,
    subtotal: precio ? precio * c.carr_cant : 0, carr_fech: c.carr_fech, carr_fmod: c.carr_fmod,
  }
}
function favRow(f: Row): Row {
  const a = art(f.art_codi) || {}
  return {
    fav_codi: f.fav_codi, cli_codi: f.cli_codi, art_codi: f.art_codi, art_nomb: a.art_nomb, art_desc: a.art_desc,
    art_pnet: a.art_pnet, art_pfin: a.art_pfin, art_stk: a.art_stk, art_img_url: a.art_img1_url ?? null,
    art_acti: a.art_acti, mar_nomb: a.mar_nomb, sru_nomb: a.sru_nomb, fav_fecha: f.fav_fecha,
  }
}
function detalleRow(ped: Row, d: Row): Row {
  const a = art(d.art_codi) || {}
  const congelado = ped.ped_exp && d.art_pfin !== undefined
  return {
    dpe_codi: d.dpe_codi, ped_codi: ped.ped_codi, art_codi: d.art_codi, art_nomb: a.art_nomb, art_cn: a.art_cn ?? null,
    dpe_cant: d.dpe_cant,
    art_pnet: congelado ? d.art_pnet : num(a.art_pnet),
    art_pfin: congelado ? d.art_pfin : num(a.art_pfin),
    art_descu: a.art_descu, art_stk: a.art_stk, art_img1_url: a.art_img1_url ?? null,
  }
}
function pedidoRow(p: Row): Row {
  const detalles = (p.detalles || []).map((d: Row) => detalleRow(p, d))
  const total = detalles.reduce((s: number, d: Row) => s + d.dpe_cant * num(d.art_pfin), 0)
  const c = cli(p.cli_codi) || {}
  return {
    ...p,
    cli_nomb: c.cli_nomb, cli_ndoc: c.cli_ndoc ?? null, cli_emai: c.cli_emai ?? null, cli_tele: c.cli_tele ?? null,
    cli_dire: c.cli_dire ?? null, loc_nomb: c.loc_nomb ?? null,
    ped_tota: dec(total),
    detalles,
  }
}

// ---------------------------------------------------------------------------
// Archivos (PDF / Excel pre-generados en public/demo-files)
// ---------------------------------------------------------------------------
async function file(path: string, type: string, filename: string, fallback?: string) {
  const _fetch = (window as any).__demoOriginalFetch as typeof fetch
  let r = await _fetch(`/demo-files/${path}`)
  if (!r.ok && fallback) r = await _fetch(`/demo-files/${fallback}`)
  if (!r.ok) return json({ success: false, detail: "Archivo de demo no disponible" }, 404)
  return new Response(await r.blob(), {
    status: 200,
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${filename}"` },
  })
}
const PDF = "application/pdf"
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

// ---------------------------------------------------------------------------
// Cuenta corriente (misma lógica que CuentaCorrienteService para estos datos)
// ---------------------------------------------------------------------------
function extracto(cli_codi: number, desde: string, hasta: string) {
  const cpbs = S.comprobantes
    .filter((c: Row) => c.cli_codi === cli_codi && !c.cpb_band && c.cpb_fech && (c.cpb_tipo === "C" || c.cpb_cvta === "CTC"))
    .sort((a: Row, b: Row) =>
      a.cpb_fech.localeCompare(b.cpb_fech) || b.cpb_tipo.localeCompare(a.cpb_tipo) || a.cpb_nume - b.cpb_nume || a.cpb_codi - b.cpb_codi)
  const movs = (c: Row): [string, number][] => {
    const tota = num(c.cpb_tota)
    if (c.cpb_tipo === "V") {
      const imp = c.vtas_band ? tota : tota * (c.com_deha ?? 1)
      return [[c.cpb_conc || `${c.com_codi} Nº ${c.cpb_pref || ""} ${String(c.cpb_nume || 0).padStart(8, "0")}`, imp]]
    }
    const out: [string, number][] = []
    if (tota) out.push([`Recibo n° ${c.cpb_nume}`, -tota])
    if (num(c.cob_iade) < 0) out.push([`Adelantos Recibo N° ${c.cpb_nume}`, num(c.cob_iade)])
    return out
  }
  let saldo = 0
  for (const c of cpbs.filter((c: Row) => c.cpb_fech < desde)) for (const [, i] of movs(c)) saldo += i
  const saldo_inicial = saldo
  const renglones: Row[] = []
  for (const c of cpbs.filter((c: Row) => c.cpb_fech >= desde && c.cpb_fech <= hasta)) {
    for (const [concepto, imp] of movs(c)) {
      saldo += imp
      renglones.push({
        cpb_codi: c.cpb_codi, fecha: c.cpb_fech, concepto,
        debito: imp >= 0 ? imp : null, credito: imp < 0 ? (c.cpb_tipo === "V" ? imp : -imp) : null,
        saldo: Math.round(saldo * 100) / 100, es_detalle: false, ref_cpb_codi: null,
      })
    }
  }
  return { saldo_inicial: Math.round(saldo_inicial * 100) / 100, renglones, saldo_final: Math.round(saldo * 100) / 100 }
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
type Ctx = { method: string; path: string; q: URLSearchParams; url: URL; headers: Headers; body: Row }

function vendedorDe(c: Ctx) {
  const t = claims(c.headers)
  return t?.vendedor_suplantante ? ven(t.vendedor_suplantante) : null
}
function carritoDe(c: Ctx, cli_codi: number, delCliente = false) {
  const vc = delCliente ? null : (claims(c.headers)?.vendedor_suplantante ?? null)
  return S.carrito.filter((i: Row) => i.cli_codi === cli_codi && (i.ven_codi ?? null) === vc)
}
function clientesFiltrados(c: Ctx) {
  const { q } = c
  let rows: Row[] = S.clientes
  const vc = q.get("ven_codi")
  if (vc && !ven(vc)?.ven_gere) rows = rows.filter((r) => r.ven_codi === Number(vc))
  const acti = q.get("cli_acti")?.toLowerCase()
  if (acti === "true" || acti === "1") rows = rows.filter((r) => r.cli_acti === true)
  if (acti === "false" || acti === "0") rows = rows.filter((r) => !r.cli_acti)
  if (q.get("loc_codi")) rows = rows.filter((r) => r.loc_codi === Number(q.get("loc_codi")))
  if (q.get("zon_codi")) rows = rows.filter((r) => r.zon_codi === Number(q.get("zon_codi")))
  const s = (q.get("search") || "").trim()
  if (s) {
    for (const t of s.split(/\s+/)) {
      const tc = t.replace(/[\s-]/g, "")
      rows = rows.filter((r) => norm(r.cli_nomb).includes(norm(t)) || norm(r.cli_emai).includes(norm(t)) ||
        (tc && String(r.cli_cuit || "").replace(/[\s-]/g, "").includes(tc)))
    }
  }
  let peds: Row[] = S.pedidos.filter((p: Row) => p.cli_codi)
  const modo = (q.get("ped_modo") || "").toLowerCase()
  let hay = modo === "con" || modo === "sin"
  if (truthy(q.get("ped_pend"))) { peds = peds.filter((p) => !p.ped_exp); hay = true }
  if (q.get("ped_desde")) { peds = peds.filter((p) => p.ped_fech >= q.get("ped_desde")!); hay = true }
  if (q.get("ped_hasta")) { peds = peds.filter((p) => p.ped_fech <= q.get("ped_hasta")!); hay = true }
  const ids = new Set(peds.map((p) => p.cli_codi))
  if (modo === "sin") rows = rows.filter((r) => !ids.has(r.cli_codi))
  else if (hay) rows = rows.filter((r) => ids.has(r.cli_codi))
  return order(rows, new URLSearchParams(), "cli_nomb")
}
function articulosFiltrados(c: Ctx, detalle = false) {
  const { q } = c
  let rows: Row[] = S.articulos
  const ocultos = truthy(q.get("incluir_ocultos")) && !!vendedorDe(c)
  if (!detalle && !ocultos) rows = rows.filter((a) => a.art_visw)
  const marcas = inList(q, "mar_codi"), srus = inList(q, "sru_codi"), rubs = inList(q, "sru_codi__rub_codi")
  if (marcas) rows = rows.filter((a) => marcas.includes(a.mar_codi))
  if (srus) rows = rows.filter((a) => srus.includes(a.sru_codi))
  if (rubs) rows = rows.filter((a) => rubs.includes(rubDeSru(a.sru_codi)))
  for (const k of ["art_acti", "art_visw", "art_carru", "art_prodr"]) {
    const b = boolParam(q, k)
    if (b !== undefined) rows = rows.filter((a) => !!a[k] === b)
  }
  if (q.get("art_stk")) rows = rows.filter((a) => a.art_stk === Number(q.get("art_stk")))
  if (q.get("art_stk__gt")) rows = rows.filter((a) => a.art_stk > Number(q.get("art_stk__gt")))
  if (q.get("art_pfin__gte")) rows = rows.filter((a) => num(a.art_pfin) >= Number(q.get("art_pfin__gte")))
  if (q.get("art_pfin__lte")) rows = rows.filter((a) => num(a.art_pfin) <= Number(q.get("art_pfin__lte")))
  rows = search(rows, q, ["art_nomb", "art_codi", "art_cn", "art_palac", "mar_nomb"])
  return order(rows, q, "art_nomb")
}

/** CRUD genérico para una tabla */
function crud(c: Ctx, table: string, pk: string, id: string | undefined, opts: {
  list?: (rows: Row[]) => Row[]; paginated?: boolean; searchFields?: string[]; ordering?: string; ro?: boolean
} = {}) {
  const rows: Row[] = S[table]
  if (!id) {
    if (c.method === "GET") {
      let r = opts.list ? opts.list(rows) : rows
      if (opts.searchFields) r = search(r, c.q, opts.searchFields)
      r = order(r, c.q, opts.ordering)
      return opts.paginated === false ? json(r) : paginate(r, c.q, c.url)
    }
    if (c.method === "POST" && !opts.ro) {
      const items = Array.isArray(c.body) ? c.body : [c.body]
      const out = items.map((b) => {
        const nuevo: Row = { ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, coerce(v)])) }
        if (nuevo[pk] === undefined || nuevo[pk] === "") nuevo[pk] = nextId(rows, pk)
        else nuevo[pk] = Number(nuevo[pk]) || nuevo[pk]
        const i = rows.findIndex((r) => r[pk] == nuevo[pk])
        if (i >= 0) rows[i] = { ...rows[i], ...nuevo }
        else rows.push(nuevo)
        return i >= 0 ? rows[i] : nuevo
      })
      save()
      return json(Array.isArray(c.body) ? out : out[0], 201)
    }
    return json({ detail: "Método no permitido." }, 405)
  }
  const i = rows.findIndex((r) => String(r[pk]) === id)
  if (i < 0) return notFound()
  if (c.method === "GET") return json(rows[i])
  if (opts.ro) return json({ detail: "Método no permitido." }, 405)
  if (c.method === "PUT" || c.method === "PATCH") {
    const cambios = Object.fromEntries(Object.entries(c.body).filter(([k]) => !k.startsWith("__file_")).map(([k, v]) => [k, coerce(v)]))
    rows[i] = { ...rows[i], ...cambios }
    save()
    return json(rows[i])
  }
  if (c.method === "DELETE") {
    rows.splice(i, 1)
    save()
    return new Response(null, { status: 204 })
  }
  return json({ detail: "Método no permitido." }, 405)
}

async function route(c: Ctx): Promise<Response> {
  const seg = c.path.split("/").filter(Boolean)
  const [r0, r1, r2] = seg
  const M = c.method
  const t = claims(c.headers)

  switch (r0) {
    // ----------------------------- auth ---------------------------------
    case "health": return json({ status: "ok", demo: true })
    case "csrf": return json({ csrfToken: "demo" })
    case "token":
      if (r1 === "refresh") {
        try {
          const p = JSON.parse(decodeURIComponent(escape(atob(String(c.body.refresh).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")))))
          const { token_type, exp, iat, jti, ...rest } = p
          return json({ access: jwt(rest) })
        } catch { return json({ detail: "Token inválido" }, 401) }
      }
      if (c.body.password === CLAVE_DEMO) return json({ access: jwt({ user_id: 1 }), refresh: jwt({ user_id: 1 }, "refresh") })
      return json({ detail: "Credenciales inválidas" }, 401)

    case "cliente-login": {
      const email = String(c.body.email || "").trim().toLowerCase()
      const pass = c.body.password ?? c.body.cli_clav
      if (!email || !pass) return json({ success: false, detail: "Email y contraseña requeridos" }, 400)
      const cl = S.clientes.find((x: Row) => String(x.cli_emai || "").toLowerCase() === email)
      if (!cl) return json({ success: false, detail: "Email o contraseña incorrectos" }, 401)
      if (S.clientesSinClave.includes(cl.cli_codi) && !claves[cl.cli_codi]) {
        if (S.registros.some((r: Row) => r.reg_emai === email && r.__pendienteClave))
          return json({ success: false, detail: "Ya está registrado. Espere a ser aprobado e iniciá sesión." })
        return json({ success: false, sin_contrasena: true, detail: "Tu cuenta todavía no tiene una contraseña asignada. Por favor, asigná una nueva contraseña." })
      }
      if (!cl.cli_acti) return json({ success: false, detail: "Tu cuenta está pendiente de activación. Por favor, espere a que sea activada." }, 401)
      if (pass !== claveDe("cli", cl.cli_codi)) return json({ success: false, detail: "Email o contraseña incorrectos" }, 401)
      const payload = { user_id: cl.cli_codi, user_type: "cliente" }
      return json({
        success: true, access: jwt(payload), refresh: jwt(payload, "refresh"),
        cliente: {
          cli_codi: cl.cli_codi, cli_nomb: cl.cli_nomb, cli_emai: cl.cli_emai, cli_ndoc: cl.cli_ndoc, cli_celu: cl.cli_celu,
          cli_tele: cl.cli_tele, cli_dire: cl.cli_dire, cli_fchc: cl.cli_fchc, cli_desc: num(cl.cli_desc),
          cli_precs1: num(cl.cli_precs1), cli_precs2: num(cl.cli_precs2), loc_codi: cl.loc_codi, loc_nomb: cl.loc_nomb,
          ven_codi: cl.ven_codi ?? null, ven_gere: !!ven(cl.ven_codi)?.ven_gere,
        },
      })
    }
    case "vendedores-login": {
      const user = String(c.body.username || c.body.ven_usua || "").trim()
      const pass = c.body.password ?? c.body.ven_clav
      if (!user || !pass) return json({ success: false, detail: "Usuario y contraseña requeridos" }, 400)
      const v = S.vendedores.find((x: Row) => x.ven_usua === user && x.ven_actv === 1)
      if (!v || pass !== claveDe("ven", v.ven_codi)) return json({ success: false, detail: "Usuario o contraseña incorrectos" }, 401)
      const cartera = v.ven_gere ? S.clientes : S.clientes.filter((x: Row) => x.ven_codi === v.ven_codi)
      if (!cartera.length) return json({ success: false, detail: "Vendedor sin clientes asignados" }, 403)
      const cl = order(cartera, new URLSearchParams(), "cli_nomb")[0]
      const payload = { user_id: cl.cli_codi, user_type: "cliente", vendedor_suplantante: v.ven_codi }
      return json({
        success: true, access: jwt(payload), refresh: jwt(payload, "refresh"),
        message: `Vendedor ${v.ven_nomb} autenticado como cliente ${cl.cli_nomb}`,
        vendedor: {
          ven_codi: v.ven_codi, ven_nomb: v.ven_nomb, ven_usua: v.ven_usua, ven_emai: v.ven_emai, ven_tele: v.ven_tele,
          ven_dom: v.ven_dom, ven_cuit: v.ven_cuit, ven_actv: v.ven_actv, ven_gere: !!v.ven_gere,
          ve_todos_clientes: !!v.ven_gere, loc_codi: v.loc_codi,
        },
        cliente_activo: {
          cli_codi: cl.cli_codi, cli_nomb: cl.cli_nomb, cli_emai: cl.cli_emai, cli_ndoc: cl.cli_ndoc, cli_celu: cl.cli_celu,
          cli_tele: cl.cli_tele, cli_dire: cl.cli_dire, loc_codi: cl.loc_codi, ven_gere: !!v.ven_gere,
        },
      })
    }
    case "vendedor":
      if (r1 === "impersonate") {
        const cl = cli(c.body.cli_codi)
        if (!cl) return json({ success: false, error: "Cliente no encontrado" }, 404)
        return json({ success: true, cliente: cl, impersonation: { isImpersonating: true, vendedor: { ven_codi: cl.ven_codi, ven_nomb: ven(cl.ven_codi)?.ven_nomb ?? null } } })
      }
      if (r1 === "stop-impersonation") return json({ success: true, message: "Impersonation stopped", vendedor: null })
      if (r1 === "check-impersonation") return json({ isImpersonating: false, vendedor: null })
      break

    case "cliente-asignar-clave": {
      const email = String(c.body.email || "").trim().toLowerCase()
      const cl = S.clientes.find((x: Row) => String(x.cli_emai || "").toLowerCase() === email)
      if (!cl) return json({ success: false, detail: "No existe un cliente con ese email" }, 404)
      claves[cl.cli_codi] = c.body.password
      save()
      return json({ success: true, message: "Tu nueva contraseña fue registrada. En breve podrás iniciar sesión con ella." })
    }
    case "cliente-register": {
      const email = String(c.body.email || "").trim().toLowerCase()
      if (S.registros.some((r: Row) => r.reg_emai === email) || S.clientes.some((x: Row) => x.cli_emai === email))
        return json({ success: false, detail: "El email ya está registrado" }, 400)
      const reg = { reg_codi: nextId(S.registros, "reg_codi"), reg_nomb: c.body.name || c.body.nombre, reg_emai: email, reg_clie: "N", reg_fchc: nowIso(), reg_fmod: nowIso() }
      S.registros.push(reg)
      save()
      return json({ success: true, message: "Registro recibido (demo). Un administrador debe aprobarlo.", registro: reg }, 201)
    }
    case "cliente-cambiar-clave": {
      if (!t) return json({ success: false, detail: "Token requerido" }, 401)
      if (t.vendedor_suplantante) return json({ success: false, detail: "No se puede cambiar la contraseña del cliente durante una suplantación" }, 403)
      const actual = claveDe("cli", t.user_id)
      if (c.body.current_password !== actual) return json({ success: false, detail: "La contraseña actual es incorrecta" }, 400)
      claves[t.user_id] = c.body.new_password
      save()
      return json({ success: true, message: "Tu contraseña fue actualizada. Desde ahora iniciá sesión con tu nueva clave." })
    }
    case "cliente-update-password":
      return json({ success: true, message: "Contraseña actualizada (demo)" })
    case "cliente-update-parametros": {
      const cl = cli(t?.user_id ?? c.body.cli_codi)
      if (!cl) return json({ success: false, detail: "Cliente no encontrado" }, 404)
      for (const k of ["cli_precs1", "cli_precs2", "cli_desc"]) if (c.body[k] !== undefined && c.body[k] !== null) cl[k] = dec(Number(c.body[k]))
      save()
      return json({ success: true, message: "Parámetros actualizados", cliente: { cli_codi: cl.cli_codi, cli_nomb: cl.cli_nomb, cli_emai: cl.cli_emai, cli_precs1: num(cl.cli_precs1), cli_precs2: num(cl.cli_precs2), cli_desc: num(cl.cli_desc) } })
    }
    case "contacto-enviar":
      return json({ success: true, message: "Tu mensaje ha sido enviado correctamente (demo: no se envía ningún correo)" })
    case "auth":
      if (r1 === "validate-reset-token") return json({ valid: true, success: true, email: "cliente@demo.local" })
      return json({ success: true, message: "Demo: no se envían correos. Usá la clave demo123." })

    // ----------------------------- catálogo ------------------------------
    case "articulos": {
      if (r1 === "carrusel") return json(articulosFiltrados(c).filter((a) => a.art_carru))
      if (r1 === "activos") return json(articulosFiltrados(c).filter((a) => a.art_acti && a.art_visw))
      if (r1 === "frontend") {
        const ids = new Set(articulosFiltrados(c).map((a) => a.art_codi))
        return json(S.articulosFrontend.filter((a: Row) => ids.has(a.codigoArticulo)))
      }
      if (r1 === "precios") {
        const p = articulosFiltrados(c).map((a) => num(a.art_pfin))
        return json({ min_price: p.length ? Math.min(...p) : 0, max_price: p.length ? Math.max(...p) : 0 })
      }
      if (r1 === "exportar-excel" || r1 === "exportar-pdf") {
        const conPrecios = !!t
        const ext = r1 === "exportar-excel" ? "xlsx" : "pdf"
        return file(`articulos${conPrecios ? "" : "-sin-precios"}.${ext}`, ext === "pdf" ? PDF : XLSX, `articulos_demo.${ext}`)
      }
      if (!r1 && M === "GET") return paginate(articulosFiltrados(c), c.q, c.url)
      if (r1 && (M === "PATCH" || M === "PUT")) {
        // imágenes subidas: actualizar también las *_url
        for (const k of ["art_img1", "art_img2", "art_img3"]) {
          if (c.body[`__file_${k}`]) c.body[`${k}_url`] = c.body[k]
          else if (k in c.body && (c.body[k] === "" || c.body[k] === null)) { c.body[k] = null; c.body[`${k}_url`] = null }
        }
      }
      return crud(c, "articulos", "art_codi", r1)
    }
    case "marcas": return crud(c, "marcas", "mar_codi", r1, { searchFields: ["mar_nomb"], ordering: "mar_nomb" })
    case "rubros": return crud(c, "rubros", "rub_codi", r1, { searchFields: ["rub_nomb"], ordering: "rub_nomb" })
    case "subrubros": {
      if (r1 === "por_rubro") return json(S.subrubros.filter((s: Row) => s.rub_codi === Number(c.q.get("rub_codi"))))
      const rubs = inList(c.q, "rub_codi")
      return crud(c, "subrubros", "sru_codi", r1, {
        list: (rows) => (rubs ? rows.filter((s) => rubs.includes(s.rub_codi)) : rows),
        searchFields: ["sru_nomb", "rub_nomb"], ordering: "rub_codi,sru_nomb",
      })
    }
    case "provincias": return crud(c, "provincias", "pci_codi", r1)
    case "zonas": return crud(c, "zonas", "zon_codi", r1)
    case "localidades":
      if (r1 === "frontend") return json(S.localidadesFrontend)
      return crud(c, "localidades", "loc_codi", r1, { paginated: false })
    case "general": return crud(c, "general", "gen_codi", r1, { paginated: false })
    case "cuentas-bancarias": return crud(c, "cuentasBancarias", "bco_codi", r1, { searchFields: ["bco_nomb", "bco_ali"] })
    case "usuarios": return paginate([], c.q, c.url)
    case "tipos-comprobante": return crud(c, "tiposComprobante", "com_codi", r1, { paginated: false, ro: true })

    case "novedades": {
      if (r1 === "publicadas") return json(S.novedades.filter((n: Row) => n.nov_acti && !n.nov_bann))
      if (!r1 && M === "POST") {
        const b = c.body
        const nuevo: Row = {
          nov_codi: nextId(S.novedades, "nov_codi"), nov_nomb: b.nov_nomb, nov_titl: b.nov_titl ?? null, nov_desc: b.nov_desc ?? null,
          nov_img: b.nov_img ?? null, nov_img_url: b.nov_img ?? null, nov_cate: b.nov_cate || "otro",
          nov_acti: coerce(b.nov_acti ?? true), nov_bann: coerce(b.nov_bann ?? false), nov_prodr: coerce(b.nov_prodr ?? false),
          art_carru: b.art_carru ? Number(b.art_carru) : null, nov_fechi: b.nov_fechi || null, nov_fechf: b.nov_fechf || null,
          nov_arts: [].concat(b.nov_arts || []).map(Number),
        }
        nuevo.articulo = S.articulosFrontend.find((a: Row) => a.codigoArticulo === nuevo.art_carru) || null
        nuevo.articulos_pedido = nuevo.nov_arts.map(art).filter(Boolean)
        S.novedades.unshift(nuevo)
        save()
        return json(nuevo, 201)
      }
      if (r1 && (M === "PATCH" || M === "PUT")) {
        if (c.body.__file_nov_img) c.body.nov_img_url = c.body.nov_img
        if (c.body.nov_arts !== undefined) {
          c.body.nov_arts = [].concat(c.body.nov_arts || []).map(Number)
          c.body.articulos_pedido = c.body.nov_arts.map(art).filter(Boolean)
        }
        if (c.body.art_carru !== undefined) {
          c.body.art_carru = c.body.art_carru ? Number(c.body.art_carru) : null
          c.body.articulo = S.articulosFrontend.find((a: Row) => a.codigoArticulo === c.body.art_carru) || null
        }
      }
      return crud(c, "novedades", "nov_codi", r1, {
        list: (rows) => rows.filter((n) => ["nov_bann", "nov_prodr", "nov_acti"].every((k) => boolParam(c.q, k) === undefined || !!n[k] === boolParam(c.q, k)) &&
          (!c.q.get("nov_cate") || n.nov_cate === c.q.get("nov_cate"))),
        searchFields: ["nov_nomb", "nov_codi"],
      })
    }

    // ----------------------------- personas ------------------------------
    case "clientes": {
      const vend = vendedorDe(c)
      if (t?.vendedor_suplantante && (!vend || vend.ven_actv !== 1))
        return json({ success: false, detail: "El vendedor de esta sesión está dado de baja. Volvé a iniciar sesión.", code: "VENDEDOR_INACTIVO" }, 403)
      if (r1 === "filtros") {
        const cartera = clientesFiltrados({ ...c, q: new URLSearchParams({ ven_codi: c.q.get("ven_codi") || "" }) })
        const zonas = new Map<number, string>(), locs = new Map<number, string>()
        cartera.forEach((x) => { if (x.zon_codi) zonas.set(x.zon_codi, x.zon_nomb); if (x.loc_codi) locs.set(x.loc_codi, x.loc_nomb) })
        const srt = (m: Map<number, string>, a: string, b: string) => [...m].map(([k, v]) => ({ [a]: k, [b]: v })).sort((x, y) => norm(x[b]).localeCompare(norm(y[b])))
        return json({ zonas: srt(zonas, "zon_codi", "zon_nomb"), localidades: srt(locs, "loc_codi", "loc_nomb") })
      }
      if (!r1 && M === "GET") return paginate(clientesFiltrados(c), c.q, c.url)
      return crud(c, "clientes", "cli_codi", r1)
    }
    case "vendedores": return crud(c, "vendedores", "ven_codi", r1, { searchFields: ["ven_nomb", "ven_doc", "ven_emai"], ordering: "ven_nomb" })
    case "registros":
      if (r1 && (r2 === "aprobar" || r2 === "rechazar")) {
        const reg = S.registros.find((r: Row) => String(r.reg_codi) === r1)
        if (!reg) return notFound()
        reg.reg_clie = r2 === "aprobar" ? "S" : "N"
        save()
        return json({ success: true, registro: reg })
      }
      return crud(c, "registros", "reg_codi", r1, { searchFields: ["reg_nomb", "reg_emai", "reg_cuit"] })

    // ----------------------------- favoritos / carrito --------------------
    case "favoritos": {
      if (r1 === "cliente") return json(S.favoritos.filter((f: Row) => f.cli_codi === Number(c.q.get("cli_codi"))).map(favRow))
      if (!r1 && M === "GET") {
        const cc = c.q.get("cli_codi")
        const rows = S.favoritos.filter((f: Row) => !cc || f.cli_codi === Number(cc)).sort((a: Row, b: Row) => b.fav_fecha.localeCompare(a.fav_fecha))
        return paginate(rows.map(favRow), c.q, c.url)
      }
      if (r1 && M === "DELETE") return crud(c, "favoritos", "fav_codi", r1)
      if (r1) { const f = S.favoritos.find((x: Row) => String(x.fav_codi) === r1); return f ? json(favRow(f)) : notFound() }
      break
    }
    case "favoritos-manage": {
      const { cli_codi, art_codi } = c.body
      if (!cli_codi || !art_codi) return json({ success: false, detail: "cli_codi y art_codi son requeridos" }, 400)
      if (!cli(cli_codi)) return json({ success: false, detail: "Cliente no encontrado" }, 404)
      if (!art(art_codi)) return json({ success: false, detail: "Artículo no encontrado" }, 404)
      const i = S.favoritos.findIndex((f: Row) => f.cli_codi === Number(cli_codi) && f.art_codi === Number(art_codi))
      if (M === "POST") {
        if (i >= 0) return json({ success: true, message: "Ya está en favoritos", fav_codi: S.favoritos[i].fav_codi, cli_codi: Number(cli_codi), art_codi: Number(art_codi) })
        const f = { fav_codi: nextId(S.favoritos, "fav_codi"), cli_codi: Number(cli_codi), art_codi: Number(art_codi), fav_fecha: nowIso() }
        S.favoritos.push(f)
        save()
        return json({ success: true, message: "Favorito agregado", ...f }, 201)
      }
      if (M === "DELETE") {
        if (i < 0) return json({ success: false, detail: "Favorito no encontrado" }, 404)
        const [f] = S.favoritos.splice(i, 1)
        save()
        return json({ success: true, message: "Favorito eliminado", fav_codi: f.fav_codi })
      }
      break
    }
    case "carrito": {
      if (r1 === "cliente") {
        const cc = Number(c.q.get("cli_codi"))
        if (!cc) return json([])
        return json(carritoDe(c, cc, (c.q.get("origen") || "").toLowerCase() === "cliente").map(carritoRow))
      }
      if (r1 === "total") {
        const cc = Number(c.q.get("cli_codi"))
        const total = cc ? carritoDe(c, cc).reduce((s: number, i: Row) => s + i.carr_cant * (num(i.carr_pfin) || num(art(i.art_codi)?.art_pfin)), 0) : 0
        return json({ total: dec(total) })
      }
      if (!r1 && M === "GET") {
        let rows: Row[] = S.carrito
        if (t) rows = rows.filter((i) => (i.ven_codi ?? null) === (t.vendedor_suplantante ?? null))
        if (c.q.get("cli_codi")) rows = rows.filter((i) => i.cli_codi === Number(c.q.get("cli_codi")))
        return json(order(rows, c.q, "-carr_fmod").map(carritoRow))
      }
      if (r1 && M === "DELETE") return crud(c, "carrito", "carr_codi", r1)
      if (r1) { const it = S.carrito.find((x: Row) => String(x.carr_codi) === r1); return it ? json(carritoRow(it)) : notFound() }
      break
    }
    case "carrito-manage": {
      const { cli_codi, art_codi } = c.body
      if (!cli_codi || !art_codi) return json({ success: false, detail: "cli_codi y art_codi son requeridos" }, 400)
      const cl = cli(cli_codi), a = art(art_codi)
      if (!cl) return json({ success: false, detail: "Cliente no encontrado" }, 404)
      if (!a) return json({ success: false, detail: "Artículo no encontrado" }, 404)
      if (!cl.cli_acti) return json({ success: false, detail: "Tu cuenta está dada de baja. Volvé a iniciar sesión.", code: "CLIENTE_INACTIVO" }, 403)
      const vc = t?.vendedor_suplantante ?? null
      const item = S.carrito.find((i: Row) => i.cli_codi === cl.cli_codi && (i.ven_codi ?? null) === vc && i.art_codi === a.art_codi)
      if (M === "POST") {
        const cant = parseInt(c.body.carr_cant ?? 1)
        if (!(cant >= 1)) return json({ success: false, detail: "Cantidad debe ser >= 1" }, 400)
        const pnet = c.body.carr_pnet || a.art_pnet, pfin = c.body.carr_pfin || a.art_pfin
        let it = item, creado = false
        if (it) { it.carr_cant += cant; it.carr_pnet = pnet; it.carr_pfin = pfin; it.carr_fmod = nowIso() }
        else {
          it = { carr_codi: nextId(S.carrito, "carr_codi"), cli_codi: cl.cli_codi, ven_codi: vc, art_codi: a.art_codi, carr_cant: cant, carr_pnet: pnet, carr_pfin: pfin, carr_fech: nowIso(), carr_fmod: nowIso() }
          S.carrito.push(it)
          creado = true
        }
        save()
        return json({ success: true, message: "Item agregado al carrito", carr_codi: it.carr_codi, cli_codi: it.cli_codi, art_codi: it.art_codi, carr_cant: it.carr_cant, carr_pnet: num(it.carr_pnet), carr_pfin: num(it.carr_pfin) }, creado ? 201 : 200)
      }
      if (M === "PUT") {
        const cant = parseInt(c.body.carr_cant)
        if (isNaN(cant)) return json({ success: false, detail: "carr_cant es requerido para actualizar" }, 400)
        if (!item) return json({ success: false, detail: "Item no está en el carrito" }, 404)
        if (cant === 0) { S.carrito.splice(S.carrito.indexOf(item), 1); save(); return json({ success: true, message: "Item eliminado del carrito" }) }
        item.carr_cant = cant
        item.carr_fmod = nowIso()
        save()
        return json({ success: true, message: "Cantidad actualizada", carr_codi: item.carr_codi, carr_cant: item.carr_cant })
      }
      if (M === "DELETE") {
        if (!item) return json({ success: false, detail: "Item no está en el carrito" }, 404)
        S.carrito.splice(S.carrito.indexOf(item), 1)
        save()
        return json({ success: true, message: "Item eliminado del carrito" })
      }
      break
    }

    // ----------------------------- pedidos --------------------------------
    case "pedidos-crear-desde-carrito": {
      const cl = cli(c.body.cli_codi)
      if (!c.body.cli_codi) return json({ success: false, detail: "cli_codi es requerido" }, 400)
      if (!cl) return json({ success: false, detail: "Cliente no encontrado" }, 404)
      if (!t) return json({ success: false, detail: "Tu sesión venció. Volvé a iniciar sesión.", code: "SESION_VENCIDA" }, 401)
      const delCliente = String(c.body.origen || "").toLowerCase() === "cliente"
      const items = carritoDe(c, cl.cli_codi, delCliente)
      if (!items.length) return json({ success: false, detail: "El carrito está vacío", code: delCliente ? "CARRITO_MODIFICADO" : null }, delCliente ? 409 : 400)
      const d = new Date()
      const ped: Row = {
        ped_codi: nextId(S.pedidos, "ped_codi"), ped_fech: today(), ped_hora: d.toTimeString().slice(0, 8), cli_codi: cl.cli_codi,
        ped_fpag: c.body.ped_fpag || "CDO", ped_obse: c.body.ped_obse ?? null, ped_exp: false, ped_fexp: null,
        ped_crea: t.vendedor_suplantante ? "V" : "C", ped_fechCr: fmtDT(d), ped_edit: null, ped_fechEd: null,
        detalles: items.map((i: Row, n: number) => ({ dpe_codi: Date.now() + n, art_codi: i.art_codi, dpe_cant: i.carr_cant })),
      }
      S.pedidos.unshift(ped)
      S.carrito = S.carrito.filter((i: Row) => !items.includes(i))
      save()
      const out = pedidoRow(ped)
      return json({ success: true, ped_codi: ped.ped_codi, pedido: out }, 201)
    }
    case "pedidos": {
      if (r1 === "cliente") {
        const cc = Number(c.q.get("cli_codi"))
        if (!cc) return json([])
        return json(S.pedidos.filter((p: Row) => p.cli_codi === cc).map(pedidoRow))
      }
      if (r1 === "marcar_exportados") {
        const ids = (c.body.ped_codis || []).map(Number)
        let n = 0
        S.pedidos.forEach((p: Row) => { if (ids.includes(p.ped_codi) && !p.ped_exp) { p.ped_exp = true; p.ped_fexp = nowIso(); n++ } })
        save()
        return json({ success: true, message: `${n} pedidos marcados como exportados`, updated_count: n, timestamp: new Date().toISOString() })
      }
      if (!r1) {
        if (M === "GET") {
          let rows: Row[] = S.pedidos
          if (c.q.get("cli_codi")) rows = rows.filter((p) => p.cli_codi === Number(c.q.get("cli_codi")))
          const e = boolParam(c.q, "ped_exp")
          if (e !== undefined) rows = rows.filter((p) => !!p.ped_exp === e)
          if (c.q.get("ped_fpag")) rows = rows.filter((p) => p.ped_fpag === c.q.get("ped_fpag"))
          return paginate(order(rows.map(pedidoRow), c.q, "-ped_codi"), c.q, c.url)
        }
        if (M === "POST") {
          const b = c.body
          if (!b.detalles?.length) return json({ detalles: ["El pedido debe tener al menos un detalle"] }, 400)
          const ped: Row = {
            ped_codi: nextId(S.pedidos, "ped_codi"), ped_fech: b.ped_fech || today(), ped_hora: new Date().toTimeString().slice(0, 8),
            cli_codi: Number(b.cli_codi), ped_fpag: b.ped_fpag || "CDO", ped_obse: b.ped_obse ?? null, ped_exp: false, ped_fexp: null,
            ped_crea: t?.vendedor_suplantante ? "V" : t ? "C" : null, ped_fechCr: fmtDT(), ped_edit: null, ped_fechEd: null,
            detalles: b.detalles.map((d: Row, n: number) => ({ dpe_codi: Date.now() + n, art_codi: Number(d.art_codi), dpe_cant: Number(d.dpe_cant) })),
          }
          S.pedidos.unshift(ped)
          save()
          return json(pedidoRow(ped), 201)
        }
      }
      const p = S.pedidos.find((x: Row) => String(x.ped_codi) === r1)
      if (!p) return notFound()
      if (M === "GET") return json(pedidoRow(p))
      if (p.ped_exp) return json({ detail: `No se puede ${M === "DELETE" ? "eliminar" : "editar"} un pedido que ya ha sido procesado.` }, 403)
      if (M === "DELETE") { S.pedidos.splice(S.pedidos.indexOf(p), 1); save(); return new Response(null, { status: 204 }) }
      if (M === "PUT" || M === "PATCH") {
        const b = c.body
        for (const k of ["ped_fech", "ped_obse", "ped_fpag"]) if (b[k] !== undefined) p[k] = b[k]
        if (b.detalles) p.detalles = b.detalles.map((d: Row, n: number) => ({ dpe_codi: Date.now() + n, art_codi: Number(d.art_codi), dpe_cant: Number(d.dpe_cant) }))
        p.ped_edit = t?.vendedor_suplantante ? "V" : t ? "C" : null
        p.ped_fechEd = fmtDT()
        save()
        const out = pedidoRow(p)
        return json({ ...out, detalles: p.detalles.map((d: Row) => ({ art_codi: d.art_codi, dpe_cant: d.dpe_cant })) })
      }
      break
    }

    // ----------------------------- cuenta corriente ----------------------
    case "comprobantes": {
      if (!t) return json({ detail: "Token requerido" }, 401)
      const restringido = t.vendedor_suplantante ? null : Number(t.user_id)
      if (r1 && r2 === "pdf") {
        const cpb = S.comprobantes.find((x: Row) => String(x.cpb_codi) === r1)
        if (!cpb) return json({ success: false, detail: "Comprobante no encontrado" }, 404)
        if (restringido !== null && cpb.cli_codi !== restringido) return json({ success: false, detail: "No tiene acceso a este comprobante" }, 403)
        return file(`comprobantes/${cpb.cpb_codi}.pdf`, PDF, `${cpb.com_codi}_${cpb.cpb_nume}.pdf`, `comprobantes/muestra-${cpb.cpb_tipo}.pdf`)
      }
      let rows: Row[] = S.comprobantes
      if (restringido !== null) rows = rows.filter((x) => x.cli_codi === restringido)
      if (r1) { const x = rows.find((y) => String(y.cpb_codi) === r1); return x ? json(x) : notFound() }
      for (const k of ["cli_codi", "cpb_tipo", "com_codi", "cpb_cvta"]) if (c.q.get(k)) rows = rows.filter((x) => String(x[k]) === c.q.get(k))
      const band = boolParam(c.q, "cpb_band")
      if (band !== undefined) rows = rows.filter((x) => !!x.cpb_band === band)
      if (c.q.get("desde")) rows = rows.filter((x) => x.cpb_fech >= c.q.get("desde")!)
      if (c.q.get("hasta")) rows = rows.filter((x) => x.cpb_fech <= c.q.get("hasta")!)
      return paginate(order(search(rows, c.q, ["cpb_conc"]), c.q, "-cpb_fech,-cpb_codi"), c.q, c.url)
    }
    case "cuenta-corriente": {
      if (!t) return json({ success: false, detail: "Token requerido" }, 401)
      const desde = c.q.get("desde") || "", hasta = c.q.get("hasta") || ""
      if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta))
        return json({ success: false, detail: "desde y hasta son requeridos (AAAA-MM-DD)" }, 400)
      if (desde > hasta) return json({ success: false, detail: "desde no puede ser mayor que hasta" }, 400)
      const codigos = c.q.getAll("cli_codi").flatMap((v) => v.split(",")).filter(Boolean).map(Number)
      if (!codigos.length) return json({ success: false, detail: "cli_codi requerido" }, 400)
      if (!t.vendedor_suplantante && codigos.some((x) => x !== Number(t.user_id)))
        return json({ success: false, detail: "No tiene acceso a esta cuenta corriente" }, 403)
      if (r1 === "pdf") return file(`cuenta-corriente/${codigos[0]}.pdf`, PDF, `cuenta_corriente_${codigos[0]}.pdf`, "cuenta-corriente/1001.pdf")
      const cl = cli(codigos[0])
      if (!cl) return json({ success: false, detail: "Cliente no encontrado" }, 404)
      return json({
        cliente: { cli_codi: cl.cli_codi, cli_nomb: cl.cli_nomb, cli_cuit: cl.cli_cuit, cli_dire: cl.cli_dire, cli_tele: cl.cli_tele, loc_nomb: cl.loc_nomb ?? null },
        desde, hasta, ...extracto(cl.cli_codi, desde, hasta),
      })
    }
    case "saldos-clientes":
    case "ventas-vendedor": {
      const v = vendedorDe(c)
      if (!v) return json({ success: false, detail: "Solo disponible para vendedores" }, 403)
      const carpeta = r0 === "saldos-clientes" ? "saldos" : "ventas"
      return file(`${carpeta}/${v.ven_codi}.pdf`, PDF, `${carpeta}_demo.pdf`, `${carpeta}/3.pdf`)
    }

    // ----------------------------- integraciones (no aplican) ------------
    case "importar_datos":
    case "actualizar-precios":
    case "actualizar-claves":
      return json({ success: true, detail: "Demo: sin integración" })
  }

  console.warn("[demo] endpoint no simulado:", M, c.path + (c.url.search || ""))
  return json({ detail: "Endpoint no disponible en la demo" }, 404)
}

// ---------------------------------------------------------------------------
// Instalación: intercepta window.fetch para las URLs de la API
// ---------------------------------------------------------------------------
export function installDemoApi() {
  if (typeof window === "undefined" || (window as any).__demoApiInstalled) return
  ;(window as any).__demoApiInstalled = true
  const original = window.fetch.bind(window)
  ;(window as any).__demoOriginalFetch = original

  const base = process.env.NEXT_PUBLIC_API_URL || "/api"
  const baseUrl = new URL(base, window.location.origin)
  const basePath = baseUrl.pathname.replace(/\/$/, "")

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = input instanceof Request ? input : undefined
    const url = new URL(req ? req.url : String(input), window.location.origin)
    const esApi = url.origin === baseUrl.origin && (url.pathname === basePath || url.pathname.startsWith(basePath + "/"))
    if (!esApi) return original(input as any, init)

    const method = (init?.method || req?.method || "GET").toUpperCase()
    const headers = new Headers(init?.headers || req?.headers || {})
    if (method === "OPTIONS") return json({ status: "ok" })
    const body = method === "GET" || method === "HEAD" ? {} : await readBody(init, req)
    const path = url.pathname.slice(basePath.length)
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 120)) // latencia simulada
    try {
      return await route({ method, path, q: url.searchParams, url, headers, body })
    } catch (e: any) {
      console.error("[demo] error simulando", method, path, e)
      return json({ success: false, detail: String(e?.message || e) }, 500)
    }
  }
}
