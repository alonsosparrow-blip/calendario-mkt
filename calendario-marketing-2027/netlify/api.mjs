// API del Calendario de Marketing 2027 — Netlify Function + Netlify Blobs
// Rutas:
//   GET    /api/eventos            → lista pública (cualquier usuario)
//   POST   /api/login              → { usuario, clave } → { token, usuario }
//   POST   /api/eventos            → crear   (admin)
//   PUT    /api/eventos/:id        → editar  (admin)
//   DELETE /api/eventos/:id        → borrar  (admin)
//
// Variables de entorno (Netlify → Site configuration → Environment variables):
//   ADMIN_USERS   = "ana:ClaveSegura1,luis:OtraClave2"   (usuario:clave separados por coma)
//   TOKEN_SECRET  = cualquier texto largo y aleatorio (firma las sesiones)

import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual } from "node:crypto";
import seed from "../data/seed.mjs";

const STORE = "calendario-marketing";
const KEY = "eventos-2027";
const CATEGORIAS = ["cartelera", "comunidades", "promociones", "efemerides", "proyectos"];
const TAMANOS = ["", "pequeno", "mediano", "grande"];
const SESSION_HOURS = 12;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

// ---------- Autenticación ----------
function admins() {
  return (process.env.ADMIN_USERS || "")
    .replace(/^["'\s]+|["'\s]+$/g, "")          // quita comillas o espacios al inicio/fin
    .split(/[,;\n]+/)                              // acepta coma, punto y coma o saltos de línea
    .map((s) => s.trim().replace(/^["']+|["']+$/g, ""))
    .filter(Boolean)
    .map((s) => {
      const i = s.search(/[:=]/);                  // acepta usuario:clave o usuario=clave
      return i < 0 ? {} : { usuario: s.slice(0, i).trim().toLowerCase(), clave: s.slice(i + 1).trim() };
    })
    .filter((a) => a.usuario && a.clave);
}
const secret = () => process.env.TOKEN_SECRET || process.env.ADMIN_USERS || "cambia-este-secreto";
const sign = (payload) => createHmac("sha256", secret()).update(payload).digest("base64url");
const safeEq = (a, b) => {
  const A = Buffer.from(String(a)), B = Buffer.from(String(b));
  return A.length === B.length && timingSafeEqual(A, B);
};

function crearToken(usuario) {
  const payload = Buffer.from(JSON.stringify({ u: usuario, exp: Date.now() + SESSION_HOURS * 3600e3 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
function verificar(req) {
  const h = req.headers.get("authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [payload, firma] = token.split(".");
  if (!payload || !firma || !safeEq(firma, sign(payload))) return null;
  try {
    const { u, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (Date.now() > exp) return null;
    if (!admins().some((a) => a.usuario === u)) return null; // usuario dado de baja
    return u;
  } catch { return null; }
}

// ---------- Datos ----------
const store = () => getStore({ name: STORE, consistency: "strong" });

async function leer() {
  const s = store();
  const r = await s.getWithMetadata(KEY, { type: "json" });
  if (!r) {
    const inicial = { version: 1, actualizado: new Date().toISOString(), eventos: seed };
    await s.setJSON(KEY, inicial, { onlyIfNew: true });
    const r2 = await s.getWithMetadata(KEY, { type: "json" });
    return r2 ? { data: r2.data, etag: r2.etag } : { data: inicial, etag: null };
  }
  return { data: r.data, etag: r.etag };
}

// Lee → modifica → guarda, con reintento si otro admin guardó al mismo tiempo
async function mutar(fn) {
  const s = store();
  for (let intento = 0; intento < 12; intento++) {
    if (intento) await new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * intento));
    const { data, etag } = await leer();
    const resultado = fn(data);
    if (resultado?.error) return resultado;
    data.version = (data.version || 0) + 1;
    data.actualizado = new Date().toISOString();
    const w = await s.setJSON(KEY, data, etag ? { onlyIfMatch: etag } : {});
    if (!w || w.modified !== false) return { data, ...resultado };
    // otro admin guardó primero → se vuelve a leer y se reaplica el cambio
  }
  return { error: "Conflicto al guardar, intenta de nuevo", status: 409 };
}

function fechaValida(v) {
  if (!/^2027-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
}

function validar(body, parcial = false) {
  const e = {};
  if (!parcial || "titulo" in body) {
    const t = String(body.titulo || "").trim();
    if (!t) return { error: "El título es obligatorio" };
    e.titulo = t.slice(0, 120);
  }
  if (!parcial || "categoria" in body) {
    if (!CATEGORIAS.includes(body.categoria)) return { error: "Categoría no válida" };
    e.categoria = body.categoria;
  }
  for (const k of ["inicio", "fin"]) {
    if (!parcial || k in body) {
      const v = String(body[k] || "");
      if (v && !fechaValida(v)) return { error: "Las fechas deben ser días válidos del 2027" };
      e[k] = v;
    }
  }
  if (e.inicio && e.fin && e.fin < e.inicio) return { error: "La fecha de fin no puede ser anterior al inicio" };
  if (!parcial || "mes" in body || e.inicio) {
    const mes = e.inicio ? Number(e.inicio.slice(5, 7)) : Number(body.mes);
    if (!(mes >= 1 && mes <= 12)) return { error: "Mes no válido" };
    e.mes = mes;
  }
  if (!parcial || "tamano" in body) {
    const t = String(body.tamano || "");
    if (!TAMANOS.includes(t)) return { error: "Tamaño no válido" };
    e.tamano = t;
  }
  if (!parcial || "notas" in body) e.notas = String(body.notas || "").slice(0, 500);
  return { evento: e };
}

// ---------- Router ----------
export default async (req) => {
  const url = new URL(req.url);
  const partes = url.pathname.replace(/^\/(\.netlify\/functions\/api|api)\/?/, "").split("/").filter(Boolean);
  const [recurso, id] = partes;

  try {
    if (recurso === "login" && req.method === "POST") {
      const { usuario = "", clave = "" } = await req.json().catch(() => ({}));
      const u = String(usuario).trim().toLowerCase();
      const lista = admins();
      if (!lista.length) {
        return json({ error: "Aún no hay administradores activos en Netlify. Revisa la variable ADMIN_USERS y vuelve a publicar (Deploys → Trigger deploy)." }, 401);
      }
      const ok = lista.find((a) => a.usuario === u && safeEq(a.clave, String(clave).trim()));
      if (!ok) {
        const existe = lista.some((a) => a.usuario === u);
        console.log(`Login fallido: usuario "${u}" ${existe ? "existe pero la clave no coincide" : "no está en ADMIN_USERS"}. Usuarios configurados: ${lista.map((a) => a.usuario).join(", ")}`);
        return json({ error: existe ? "La clave no coincide para ese usuario" : "Ese usuario no está en la lista de administradores" }, 401);
      }
      return json({ token: crearToken(u), usuario: u });
    }

    if (recurso !== "eventos") return json({ error: "No encontrado" }, 404);

    if (req.method === "GET") {
      const { data } = await leer();
      return json(data);
    }

    const usuario = verificar(req);
    if (!usuario) return json({ error: "Sesión no válida o vencida. Vuelve a ingresar." }, 401);
    const body = await req.json().catch(() => ({}));
    const sello = { editadoPor: usuario, editadoEn: new Date().toISOString() };

    if (req.method === "POST" && !id) {
      const v = validar(body);
      if (v.error) return json(v, 400);
      const nuevo = { id: "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ...v.evento, ...sello };
      const r = await mutar((d) => { d.eventos.push(nuevo); });
      return r.error ? json({ error: r.error }, r.status || 400) : json({ ok: true, evento: nuevo, ...r.data }, 201);
    }

    if (req.method === "PUT" && id) {
      const v = validar(body, true);
      if (v.error) return json(v, 400);
      const r = await mutar((d) => {
        const ev = d.eventos.find((x) => x.id === id);
        if (!ev) return { error: "El tema ya no existe", status: 404 };
        Object.assign(ev, v.evento, sello);
        // si cambian el mes y la fecha ya no cae en ese mes, se limpia la fecha
        if ("mes" in body && !("inicio" in body) && ev.inicio && Number(ev.inicio.slice(5, 7)) !== ev.mes) {
          ev.inicio = ""; ev.fin = "";
        }
      });
      return r.error ? json({ error: r.error }, r.status || 400) : json({ ok: true, ...r.data });
    }

    if (req.method === "DELETE" && id) {
      const r = await mutar((d) => {
        const n = d.eventos.length;
        d.eventos = d.eventos.filter((x) => x.id !== id);
        if (d.eventos.length === n) return { error: "El tema ya no existe", status: 404 };
      });
      return r.error ? json({ error: r.error }, r.status || 400) : json({ ok: true, ...r.data });
    }

    return json({ error: "Método no permitido" }, 405);
  } catch (err) {
    console.error(err);
    return json({ error: "Error del servidor" }, 500);
  }
};

export const config = { path: ["/api/*"] };
