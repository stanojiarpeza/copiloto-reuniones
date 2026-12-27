'use strict';
// Conexion a Supabase (PostgreSQL). Las mismas tablas y consultas que usaban los flujos de n8n.
const fs = require('fs');

let pool = null;

function crearPool(cfg) {
  const { Pool } = require('pg');
  const ssl = cfg.dbSsl === 'off' ? false : {
    rejectUnauthorized: true,
    ca: cfg.dbCaFile ? fs.readFileSync(cfg.dbCaFile, 'utf8') : undefined
  };
  pool = new Pool({
    host: cfg.dbHost, port: cfg.dbPort, database: cfg.dbName, user: cfg.dbUser, password: cfg.dbPassword,
    ssl: ssl, max: cfg.dbMax, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000
  });
  pool.on('error', function (e) { console.error('[db] conexion perdida:', e.message); });
  return pool;
}

// Permite cambiar la conexion en las pruebas
function usar(p) { pool = p; }

async function q(sql, params) {
  const r = await pool.query(sql, params || []);
  return r.rows;
}

// ---------- Copiloto ----------
// Quien es (por el token del equipo), cuanto uso hoy y, si se pide, la reunion guardada
async function leerContexto(sessionId, appToken, incluirSesion) {
  const rows = await q(
    `with yo as (select d.email from dispositivos d where d.token_hash = digest($2::text, 'sha256'))
     select
       (select email from yo) as email,
       case when $3::boolean then (select to_jsonb(s) from sesiones s where s.session_id = $1::text) end as sesion,
       coalesce((select u.analisis from uso_diario u
                 where u.email = (select email from yo)
                   and u.dia = (now() at time zone 'America/Lima')::date), 0) as uso_hoy`,
    [sessionId, appToken, !!incluirSesion]
  );
  return rows[0] || {};
}

async function guardarSesion(d) {
  const est = d.est || {};
  const rows = await q(
    `with s as (
       insert into sesiones (session_id, email, transcripcion, turnos_cliente, cortos_seguidos, analisis, recordatorios, estado, actualizado)
       select $1::text, nullif($2::text, ''), $3::jsonb, $4::int, $5::int, $6::int, $7::jsonb, $8::text, now()
       where $10::text <> 'si'
       on conflict (session_id) do update set
         email = coalesce(excluded.email, sesiones.email),
         transcripcion = excluded.transcripcion,
         turnos_cliente = excluded.turnos_cliente,
         cortos_seguidos = excluded.cortos_seguidos,
         analisis = excluded.analisis,
         recordatorios = excluded.recordatorios,
         estado = excluded.estado,
         actualizado = now()
       where sesiones.email is null or sesiones.email = excluded.email
       returning 1
     ),
     u as (
       insert into uso_diario (email, dia, analisis)
       select $2::text, (now() at time zone 'America/Lima')::date, 1
       where $9::text = 'si' and $2::text <> ''
       on conflict (email, dia) do update set analisis = uso_diario.analisis + 1
       returning 1
     )
     select (select count(*) from s) as sesion_guardada, (select count(*) from u) as uso_sumado`,
    [d.sessionId, d.email || '', JSON.stringify(est.transcripcion || []), est.turnosCliente || 0, est.cortosSeguidos || 0,
     est.analisis || 0, JSON.stringify(est.recordatorios || []), est.estado || 'activa',
     d.listo === true ? 'si' : 'no', d.noGuardar === true ? 'si' : 'no']
  );
  return { sesionGuardada: Number((rows[0] || {}).sesion_guardada || 0) > 0 };
}

// Guarda las ultimas 4 sugerencias, de la mas antigua a la mas nueva
// (en n8n quedaban al reves y el copiloto veia las mas viejas)
async function recordarSugerencia(sessionId, email, texto) {
  await q(
    `update sesiones set sugerencias = (
       select coalesce(jsonb_agg(x order by n), '[]'::jsonb) from (
         select x, n from jsonb_array_elements(coalesce(sugerencias, '[]'::jsonb) || jsonb_build_array($2::text))
           with ordinality t(x, n) order by n desc limit 4) y)
     where session_id = $1::text and (email is null or email = nullif($3::text, ''))`,
    [sessionId, texto, email || '']
  );
}

async function leerLlave(email, claveCifrado) {
  const rows = await q(
    `select hoja_id, pgp_sym_decrypt(refresh_token_cifrado, $2::text) as rt
     from usuarios where email = $1::text and refresh_token_cifrado is not null and hoja_id is not null`,
    [email, claveCifrado]
  );
  return rows[0] || null;
}

// ---------- Conectar Google ----------
async function buscarUsuario(email) {
  const rows = await q(
    `select (select count(*) from usuarios)::int as total,
            u.hoja_id, (u.refresh_token_cifrado is not null) as tiene_llave, (u.email is not null) as existe
     from (select 1) x left join usuarios u on u.email = $1::text`,
    [email]
  );
  return rows[0] || {};
}

async function guardarUsuario(email, refreshToken, claveCifrado, hojaId) {
  const rows = await q(
    `with t as (select encode(gen_random_bytes(24), 'hex') as tok),
     u as (
       insert into usuarios (email, refresh_token_cifrado, hoja_id, actualizado)
       values ($1::text, pgp_sym_encrypt(nullif($2::text, ''), $3::text), nullif($4::text, ''), now())
       on conflict (email) do update set
         refresh_token_cifrado = coalesce(excluded.refresh_token_cifrado, usuarios.refresh_token_cifrado),
         hoja_id = coalesce(excluded.hoja_id, usuarios.hoja_id),
         actualizado = now()
       returning email, hoja_id
     ),
     d as (
       insert into dispositivos (token_hash, email)
       select digest(t.tok, 'sha256'), u.email from t, u
       returning 1
     )
     select u.email, u.hoja_id, t.tok as app_token from u, t`,
    [email, refreshToken || '', claveCifrado, hojaId || '']
  );
  return rows[0] || null;
}

// ---------- Desconectar ----------
async function quitarEquipoOCuenta(appToken, borrarTodo) {
  const rows = await q(
    `with yo as (select email from dispositivos where token_hash = digest($1::text, 'sha256')),
     quita_equipo as (
       delete from dispositivos where token_hash = digest($1::text, 'sha256') and $2::text <> 'si' returning 1
     ),
     borra_cuenta as (
       delete from usuarios where $2::text = 'si' and email = (select email from yo) returning 1
     ),
     -- Borrar la cuenta borra TODO lo de esa persona: sus reuniones guardadas y sus conversaciones en curso
     borra_reuniones as (
       delete from reuniones where $2::text = 'si' and email = (select email from yo) returning 1
     ),
     borra_sesiones as (
       delete from sesiones where $2::text = 'si' and email = (select email from yo) returning 1
     ),
     borra_opiniones as (
       delete from opiniones where $2::text = 'si' and email = (select email from yo) returning 1
     )
     select (select email from yo) as email,
            (select count(*) from quita_equipo) as equipos_quitados,
            (select count(*) from borra_cuenta) as cuentas_borradas,
            (select count(*) from borra_reuniones) as reuniones_borradas`,
    [appToken || 'sin-token', borrarTodo ? 'si' : 'no']
  );
  return rows[0] || {};
}

// Una pregunta a la IA cuenta como un analisis del dia (protege el limite diario)
async function sumarUso(email) {
  await q(
    `insert into uso_diario (email, dia, analisis) values ($1::text, (now() at time zone 'America/Lima')::date, 1)
     on conflict (email, dia) do update set analisis = uso_diario.analisis + 1`,
    [email]
  );
}

// ---------- Modo empresa: gasto de IA por persona y por mes ----------
async function prepararEmpresa() {
  await q(`create table if not exists uso_empresa (
             email text not null, mes text not null, usd numeric not null default 0,
             actualizado timestamptz not null default now(), primary key (email, mes))`);
  // Seguridad (Supabase): nadie entra a esta tabla por la API publica; solo el servidor (dueño de la tabla)
  await q('alter table uso_empresa enable row level security');
  try { await q('revoke all on table uso_empresa from anon, authenticated'); } catch (e) { /* fuera de Supabase no existen esos roles */ }
}
async function sumarGastoEmpresa(email, mes, usd) {
  await q(`insert into uso_empresa (email, mes, usd) values ($1::text, $2::text, $3::numeric)
           on conflict (email, mes) do update set usd = uso_empresa.usd + excluded.usd, actualizado = now()`, [email, mes, usd]);
}
// Conversaciones que nadie terminó (no tienen su reunión en «Mis reuniones»), para src/recuperar.js
// minutosQuieta: solo las que llevan ese tiempo sin moverse (0 = todas)
async function sesionesSinTerminar(minLineas, minutosQuieta) {
  return q(`select s.session_id, s.email, s.inicio, s.actualizado, jsonb_array_length(s.transcripcion) as lineas, s.transcripcion
              from sesiones s
             where s.email is not null and jsonb_array_length(s.transcripcion) >= $1::int
               and ($2::int = 0 or s.actualizado < now() - make_interval(mins => $2::int))
               and not exists (select 1 from reuniones r where r.email = s.email and r.session_id = s.session_id)
             order by s.inicio`, [minLineas, Number(minutosQuieta) || 0]);
}
// Reuniones en vivo que todavía tienen su conversación en el servidor (para completarlas con el Sheets)
async function reunionesConSesion(claveCifrado) {
  return q(`select s.session_id, s.email, s.inicio, s.transcripcion, r.titulo,
                   length(coalesce(pgp_sym_decrypt(r.transcripcion_cifrada, $1::text), '')) as largo
              from sesiones s join reuniones r on r.email = s.email and r.session_id = s.session_id
             where r.origen = 'en_vivo'
             order by s.inicio`, [claveCifrado]);
}
async function leerGastoEmpresa(mes) {
  return q('select email, mes, usd from uso_empresa where mes = $1::text', [mes]);
}

// ---------- Medición del piloto: encuesta y «Tengo una duda» (nunca guarda contenido de reuniones) ----------
async function prepararOpiniones() {
  await q(`create table if not exists opiniones (
             id uuid primary key default gen_random_uuid(),
             email text not null,
             tipo text not null,                 -- 'encuesta' o 'duda'
             respuesta text not null default '', -- encuesta: muy | algo | nada | no_uso ; duda: la pantalla donde estaba
             comentario text not null default '',
             minutos_de_uso int,                 -- minutos desde que la persona empezó a usar COLLIX
             creada timestamptz not null default now())`);
  await q('create index if not exists opiniones_email on opiniones (email, creada desc)');
  try { await q('alter table opiniones enable row level security'); } catch (e) { /* nada */ }
  try { await q('revoke all on table opiniones from anon, authenticated'); } catch (e) { /* fuera de Supabase */ }
}
async function guardarOpinion(email, o) {
  const f = await q(`insert into opiniones (email, tipo, respuesta, comentario, minutos_de_uso)
                     values ($1::text, $2::text, $3::text, $4::text,
                             (select greatest(0, floor(extract(epoch from now() - creado) / 60))::int from usuarios where email = $1::text))
                     returning id`, [email, o.tipo, o.respuesta, o.comentario]);
  return (f[0] || {}).id || null;
}
// ¿Toca mostrarle la encuesta? Desde su 3.ª reunión guardada y si no respondió en los últimos 30 días
async function tocaEncuesta(email) {
  const f = await q(`select (select count(*) from reuniones where email = $1::text)::int as reuniones,
                            (select count(*) from opiniones where email = $1::text and tipo = 'encuesta' and creada > now() - interval '30 days')::int as respondidas`, [email]);
  const r = f[0] || {};
  return Number(r.reuniones || 0) >= 3 && Number(r.respondidas || 0) === 0;
}

// ---------- Privacidad: acceso solo desde el servidor, plan de cada cuenta y conservación ----------
// RLS activado sin reglas: desde fuera (anon/authenticated de Supabase) nadie lee ninguna tabla; solo el servidor.
async function prepararPrivacidad() {
  for (const t of ['usuarios', 'sesiones', 'dispositivos', 'uso_diario', 'reuniones', 'uso_empresa']) {
    try { await q('alter table ' + t + ' enable row level security'); } catch (e) { /* la tabla aún no existe */ }
    try { await q('revoke all on table ' + t + ' from anon, authenticated'); } catch (e) { /* fuera de Supabase */ }
  }
  // Plan de la cuenta: 'gratis' (90 días) o 'pago' (mientras dure la suscripción, hasta plan_vence)
  await q("alter table usuarios add column if not exists plan text not null default 'gratis'");
  await q('alter table usuarios add column if not exists plan_vence timestamptz');
}
const DIAS_PLAN_GRATIS = 90;
async function planDe(email) {
  const f = await q(`select plan, plan_vence from usuarios where email = $1::text`, [email]);
  const u = f[0] || {};
  const pago = u.plan === 'pago' && (!u.plan_vence || new Date(u.plan_vence) > new Date());
  return { plan: pago ? 'pago' : 'gratis', vence: pago && u.plan_vence ? new Date(u.plan_vence).toISOString().slice(0, 10) : '', dias: pago ? null : DIAS_PLAN_GRATIS };
}
// Borra lo que ya no se debe guardar: reuniones de cuentas sin plan de pago vigente con más de 90 días,
// y conversaciones de trabajo (sesiones) sin movimiento en 2 días (la reunión ya quedó guardada en «Mis reuniones»).
async function limpiarDatosViejos() {
  const r = await q(`with borradas as (
       delete from reuniones r
        where r.creada < now() - ($1::int * interval '1 day')
          and not exists (select 1 from usuarios u where u.email = r.email and u.plan = 'pago' and (u.plan_vence is null or u.plan_vence > now()))
        returning 1)
     select count(*)::int as n from borradas`, [DIAS_PLAN_GRATIS]);
  const s = await q(`with borradas as (delete from sesiones where actualizado < now() - interval '2 days' returning 1) select count(*)::int as n from borradas`);
  return { reuniones: Number((r[0] || {}).n || 0), sesiones: Number((s[0] || {}).n || 0) };
}

// ---------- Mis reuniones: base de datos propia (cada reunion como documento) ----------
// La transcripcion se guarda cifrada (con CLAVE_CIFRADO). Solo el servidor entra a esta tabla (RLS sin reglas).
async function prepararReuniones() {
  await q(`create table if not exists reuniones (
             id uuid primary key default gen_random_uuid(),
             email text not null,
             session_id text not null,
             origen text not null default 'en_vivo',
             titulo text not null default '',
             fecha timestamptz not null default now(),
             inicio text, fin text, duracion text,
             tipo text, objetivo text,
             etiquetas text[] not null default '{}',
             participantes jsonb not null default '[]',
             analisis jsonb not null default '{}',
             transcripcion_cifrada bytea,
             creada timestamptz not null default now(),
             actualizada timestamptz not null default now(),
             unique (email, session_id))`);
  await q('create index if not exists reuniones_email_fecha on reuniones (email, fecha desc)');
  await q('alter table reuniones enable row level security');
  try { await q('revoke all on table reuniones from anon, authenticated'); } catch (e) { /* fuera de Supabase */ }
}

// Guarda (o actualiza si ya existe esa reunion) — devuelve el id
async function guardarReunion(r, claveCifrado) {
  const filas = await q(
    `insert into reuniones (email, session_id, origen, titulo, fecha, inicio, fin, duracion, tipo, objetivo, etiquetas, participantes, analisis, transcripcion_cifrada)
     values ($1::text, $2::text, $3::text, $4::text, coalesce($5::timestamptz, now()), $6::text, $7::text, $8::text, $9::text, $10::text,
             $11::text[], $12::jsonb, $13::jsonb, pgp_sym_encrypt($14::text, $15::text))
     on conflict (email, session_id) do update set
       titulo = excluded.titulo, inicio = excluded.inicio, fin = excluded.fin, duracion = excluded.duracion,
       tipo = excluded.tipo, objetivo = excluded.objetivo,
       etiquetas = (select array(select distinct unnest(reuniones.etiquetas || excluded.etiquetas))),
       participantes = excluded.participantes, analisis = excluded.analisis,
       transcripcion_cifrada = excluded.transcripcion_cifrada, actualizada = now()
     returning id`,
    [r.email, r.sessionId, r.origen || 'en_vivo', r.titulo || '', r.fecha || null, r.inicio || '', r.fin || '', r.duracion || '',
     r.tipo || '', r.objetivo || '', r.etiquetas || [], JSON.stringify(r.participantes || []), JSON.stringify(r.analisis || {}),
     r.transcripcion || '', claveCifrado]);
  return filas[0] && filas[0].id;
}

// Lista de reuniones de una persona: la mas reciente primero (sin la transcripcion)
async function listarReuniones(email, op) {
  op = op || {};
  return q(
    `select id, origen, titulo, fecha, inicio, fin, duracion, tipo, objetivo, to_jsonb(etiquetas) as etiquetas,
            analisis->>'resumen' as resumen
       from reuniones
      where email = $1::text
        and not (origen = 'en_vivo' and duracion = 'menos de 1 min')
        and ($2::text = '' or $2::text = any(etiquetas))
        and ($3::text = '' or titulo ilike '%' || $3::text || '%' or analisis::text ilike '%' || $3::text || '%')
      order by fecha desc
      limit $4::int`,
    [email, op.etiqueta || '', op.buscar || '', Math.min(Number(op.limite) || 50, 200)]);
}

// Una reunion completa (con la transcripcion descifrada) — solo si es de esa persona
async function leerReunion(email, id, claveCifrado) {
  const filas = await q(
    `select id, origen, titulo, fecha, inicio, fin, duracion, tipo, objetivo, to_jsonb(etiquetas) as etiquetas, participantes, analisis,
            pgp_sym_decrypt(transcripcion_cifrada, $3::text) as transcripcion
       from reuniones where email = $1::text and id = $2::uuid`,
    [email, id, claveCifrado]);
  return filas[0] || null;
}

// Para relacionar con una reunion nueva: lo importante de varias reuniones pasadas (sin transcripcion)
async function resumenesDe(email, ids, etiqueta, limite) {
  return q(
    `select id, titulo, fecha, to_jsonb(etiquetas) as etiquetas, analisis from reuniones
      where email = $1::text and (id::text = any($2::text[]) or ($3::text <> '' and $3::text = any(etiquetas)))
      order by fecha desc limit $4::int`,
    [email, ids || [], etiqueta || '', Math.min(Number(limite) || 5, 8)]);
}

async function etiquetasDe(email) {
  const filas = await q(
    `select e as etiqueta, count(*)::int as n from reuniones, unnest(etiquetas) e where email = $1::text group by e order by n desc, e`,
    [email]);
  return filas;
}

async function cambiarEtiquetas(email, id, etiquetas) {
  const filas = await q('update reuniones set etiquetas = $3::text[], actualizada = now() where email = $1::text and id = $2::uuid returning id',
    [email, id, etiquetas]);
  return filas.length > 0;
}

async function cambiarTitulo(email, id, titulo) {
  const filas = await q('update reuniones set titulo = $3::text, actualizada = now() where email = $1::text and id = $2::uuid returning id', [email, id, titulo]);
  return filas.length > 0;
}

// El usuario corrige el análisis antes de compartirlo (resumen y listas)
async function cambiarAnalisis(email, id, analisis) {
  const filas = await q(`update reuniones set analisis = $3::jsonb, titulo = coalesce(nullif($4::text, ''), titulo), actualizada = now()
                          where email = $1::text and id = $2::uuid returning id`, [email, id, JSON.stringify(analisis || {}), String((analisis || {}).titulo || '').slice(0, 200)]);
  return filas.length > 0;
}

async function borrarReunion(email, id) {
  const filas = await q('delete from reuniones where email = $1::text and id = $2::uuid returning id', [email, id]);
  return filas.length > 0;
}

async function ping() { await q('select 1'); }

module.exports = { reunionesConSesion, sesionesSinTerminar, prepararOpiniones, guardarOpinion, tocaEncuesta, prepararPrivacidad, planDe, limpiarDatosViejos, DIAS_PLAN_GRATIS, cambiarAnalisis, resumenesDe, cambiarTitulo, prepararReuniones, guardarReunion, listarReuniones, leerReunion, etiquetasDe, cambiarEtiquetas, borrarReunion, crearPool, usar, leerContexto, guardarSesion, recordarSugerencia, leerLlave, buscarUsuario, guardarUsuario, quitarEquipoOCuenta, sumarUso, ping, prepararEmpresa, sumarGastoEmpresa, leerGastoEmpresa };
