// Supabase Edge Function — control antispam del registro de Bramador (29/11).
//
// La web (cartel "Antes de entrar a Bramador") y la app (bienvenida) mandan
// acá nombre, apellido y mail ANTES de guardar nada. Capas:
//   1. Campo trampa: si viene lleno, o el formulario se mandó en menos de
//      1,5 s, se contesta "ok" sin guardar nada (el robot no se entera).
//   2. Máximo 3 intentos cada 5 minutos por IP.
//   3. Nombre y apellido con sentido; mail con formato estricto, sin dominios
//      descartables (yopmail, mailinator…) ni errores típicos (hotmail.con),
//      y el dominio tiene que poder recibir mails (registro MX).
//      Si hay llave de mail (Brevo o Resend) se manda un código de 6 números
//      y no se deja entrar hasta escribirlo.
//   4. Captcha invisible de Cloudflare Turnstile, si está la llave.
// Las llaves viven en bram_config (tabla privada). Sin llaves, las capas 3 (sin
// código) y 4 quedan apagadas y el resto funciona igual.
//
// Acciones (POST JSON {accion, ...}):
//   config                                  → {captcha: sitekey|null, codigo: bool}
//   pedir {nombre, apellido, mail, origen, sitio, ms, cf}
//                                           → {ok:true, codigo?:true} | {ok:false, motivo, sugerencia?}
//   verificar {mail, codigo}                → {ok:true} | {ok:false, motivo}

import { createClient } from 'jsr:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
const ORIGENES = ['https://www.escueladewingfoil.com.ar', 'https://escueladewingfoil.com.ar'];
const CORS = (o: string | null) => ({
  'Access-Control-Allow-Origin': o && (ORIGENES.includes(o) || /^https:\/\/[a-z0-9-]+--(escueladewingfoil|universidad-wingfoil)\.netlify\.app$/.test(o) || /^http:\/\/localhost(:\d+)?$/.test(o)) ? o : ORIGENES[0],
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
  'Vary': 'Origin',
});

// Errores de tipeo frecuentes → sugerencia.
const TYPOS: Record<string, string> = {
  'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.cm': 'gmail.com', 'gmail.om': 'gmail.com', 'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmil.com': 'gmail.com', 'gmaill.com': 'gmail.com',
  'gmail.comm': 'gmail.com', 'gmail.com.ar': 'gmail.com', 'gnail.com': 'gmail.com', 'hmail.com': 'hotmail.com', 'gmm.com': 'gmail.com',
  'g.com': 'gmail.com', 'gm.com.ar': 'gmail.com', 'gmail.cim': 'gmail.com', 'gmail': 'gmail.com', 'hotmail': 'hotmail.com',
  'hotmail.con': 'hotmail.com', 'hotmail.comu': 'hotmail.com', 'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com',
  'hotmal.com': 'hotmail.com', 'hotmil.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hormail.com': 'hotmail.com',
  'homail.com': 'hotmail.com', 'yahoo.con': 'yahoo.com', 'yaho.com': 'yahoo.com', 'outlok.com': 'outlook.com',
  'outlook.con': 'outlook.com', 'icloud.con': 'icloud.com', 'iclod.com': 'icloud.com',
};
const COMUNES = new Set(['gmail.com', 'hotmail.com', 'hotmail.com.ar', 'outlook.com', 'outlook.com.ar', 'yahoo.com', 'yahoo.com.ar',
  'icloud.com', 'me.com', 'live.com', 'live.com.ar', 'msn.com', 'proton.me', 'protonmail.com', 'fibertel.com.ar']);

const json = (o: unknown, cors: Record<string, string>, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

async function config() {
  const { data } = await sb.from('bram_config').select('clave, valor')
    .in('clave', ['turnstile_sitekey', 'turnstile_secret', 'brevo_key', 'resend_key', 'mail_remitente']);
  const c: Record<string, string> = {};
  for (const r of data ?? []) if (r.valor) c[r.clave] = r.valor;
  return c;
}

async function sha(t: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ¿El dominio recibe mails? Se pregunta por DNS sobre HTTPS. Si la consulta
// falla (no responde), se deja pasar: mejor eso que trabar a alguien real.
async function recibeMails(dom: string) {
  if (COMUNES.has(dom)) return true;
  try {
    const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(dom)}&type=MX`, { signal: AbortSignal.timeout(2500) });
    if (!r.ok) return true;
    const j = await r.json();
    if (j.Status === 3) return false; // el dominio no existe
    if ((j.Answer ?? []).some((a: { type: number; data: string }) => a.type === 15 && !/^0\s+\.$/.test(a.data))) return true;
    // Sin MX: algunos dominios reciben en el registro A (regla vieja de los mails).
    const r2 = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(dom)}&type=A`, { signal: AbortSignal.timeout(2500) });
    const j2 = r2.ok ? await r2.json() : { Answer: [1] };
    return (j2.Answer ?? []).length > 0;
  } catch { return true; }
}

async function turnstileOk(secret: string, token: string, ip: string) {
  if (!token) return false;
  try {
    const f = new FormData();
    f.append('secret', secret); f.append('response', token); if (ip) f.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: f, signal: AbortSignal.timeout(5000) });
    const j = await r.json();
    return !!j.success;
  } catch { return true; } // si Cloudflare no responde, no trabamos a la gente; quedan las otras capas
}

async function mandarCodigo(c: Record<string, string>, mail: string, nombre: string, codigo: string) {
  const asunto = `${codigo} es tu código de Bramador`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:420px;margin:auto;padding:24px;color:#0B1F2A">
    <p style="font-size:16px">Hola ${nombre.replace(/[<>&"]/g, '')},</p>
    <p style="font-size:16px">Tu código para entrar a <b>Bramador</b> es:</p>
    <p style="font-size:36px;font-weight:800;letter-spacing:8px;margin:16px 0">${codigo}</p>
    <p style="font-size:14px;color:#556">Vence en 15 minutos. Si no fuiste vos, ignorá este mail.</p>
    <p style="font-size:13px;color:#889">Bramador · by Escuela de Wingfoil</p></div>`;
  const de = c.mail_remitente || 'bramador@escueladewingfoil.com.ar';
  if (c.brevo_key) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': c.brevo_key, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Bramador', email: de }, to: [{ email: mail, name: nombre }], subject: asunto, htmlContent: html }),
    });
    return r.ok;
  }
  if (c.resend_key) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${c.resend_key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: `Bramador <${de}>`, to: [mail], subject: asunto, html }),
    });
    return r.ok;
  }
  return false;
}

async function rpcBool(fn: string, args: Record<string, unknown>) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw error;
  return !!data;
}

Deno.serve(async (req) => {
  const cors = CORS(req.headers.get('origin'));
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false }, cors, 405);
  const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'sin-ip';
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { return json({ ok: false, motivo: 'datos' }, cors, 400); }
  const s = (k: string, n = 120) => String(b[k] ?? '').trim().slice(0, n);
  const c = await config();
  const conCodigo = !!((c.brevo_key || c.resend_key));

  if (b.accion === 'config') return json({ captcha: c.turnstile_sitekey && c.turnstile_secret ? c.turnstile_sitekey : null, codigo: conCodigo }, cors);

  const registrar = (que: string, motivo: string) => sb.from('bram_altas_intentos').insert({ ip, que, motivo });

  if (b.accion === 'pedir') {
    // 1. Trampa: campo invisible lleno o mandado en menos de 1,5 s → éxito falso.
    if (s('sitio') || (Number(b.ms) > 0 && Number(b.ms) < 1500)) { await registrar('pedir', 'trampa'); return json({ ok: true }, cors); }
    // 2. Límite: 3 intentos cada 5 minutos por IP.
    const { count } = await sb.from('bram_altas_intentos').select('id', { count: 'exact', head: true })
      .eq('ip', ip).eq('que', 'pedir').gte('t', new Date(Date.now() - 5 * 60e3).toISOString());
    if ((count ?? 0) >= 3) { await registrar('pedir', 'limite'); return json({ ok: false, motivo: 'espera' }, cors, 429); }
    // 4. Captcha invisible (si está prendido).
    if (c.turnstile_secret && c.turnstile_sitekey && !(await turnstileOk(c.turnstile_secret, s('cf', 2048), ip))) {
      await registrar('pedir', 'captcha'); return json({ ok: false, motivo: 'captcha' }, cors);
    }
    // 3. Datos con sentido.
    const nombre = s('nombre', 60), apellido = s('apellido', 60), mail = s('mail').toLowerCase(), origen = s('origen', 120);
    if (!(await rpcBool('_bram_nombre_ok', { p: nombre }))) { await registrar('pedir', 'nombre'); return json({ ok: false, motivo: 'nombre' }, cors); }
    if (!(await rpcBool('_bram_nombre_ok', { p: apellido }))) { await registrar('pedir', 'apellido'); return json({ ok: false, motivo: 'apellido' }, cors); }
    const dom = mail.split('@')[1] ?? '';
    if (TYPOS[dom]) { await registrar('pedir', 'typo'); return json({ ok: false, motivo: 'mail', sugerencia: mail.split('@')[0] + '@' + TYPOS[dom] }, cors); }
    if (!(await rpcBool('_bram_mail_ok', { p: mail }))) {
      const { data: d } = await sb.from('bram_desechables').select('dominio').eq('dominio', dom).maybeSingle();
      await registrar('pedir', d ? 'desechable' : 'mail');
      return json({ ok: false, motivo: d ? 'desechable' : 'mail' }, cors);
    }
    if (!(await recibeMails(dom))) { await registrar('pedir', 'sin-mx'); return json({ ok: false, motivo: 'mail' }, cors); }

    if (!conCodigo) {
      await sb.from('bram_altas').upsert({ mail, nombre, apellido, origen, ip, estado: 'validado', t: new Date().toISOString() });
      await registrar('pedir', 'ok');
      return json({ ok: true }, cors);
    }
    const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const { data: ya } = await sb.from('bram_altas').select('estado').eq('mail', mail).maybeSingle();
    await sb.from('bram_altas').upsert({
      mail, nombre, apellido, origen, ip, estado: ya?.estado === 'verificado' ? 'verificado' : 'codigo',
      codigo_hash: await sha(mail + ':' + codigo), intentos: 0, vence: new Date(Date.now() + 15 * 60e3).toISOString(), t: new Date().toISOString(),
    });
    if (!(await mandarCodigo(c, mail, nombre, codigo))) {
      // Si el servicio de mail falla, no trabamos a la gente: queda validado como sin código.
      await sb.from('bram_altas').update({ estado: 'verificado' }).eq('mail', mail);
      await registrar('pedir', 'mail-fallo');
      return json({ ok: true }, cors);
    }
    await registrar('pedir', 'codigo');
    return json({ ok: true, codigo: true }, cors);
  }

  if (b.accion === 'verificar') {
    const mail = s('mail').toLowerCase(), codigo = s('codigo', 12).replace(/\D/g, '');
    const { count } = await sb.from('bram_altas_intentos').select('id', { count: 'exact', head: true })
      .eq('ip', ip).eq('que', 'verificar').gte('t', new Date(Date.now() - 5 * 60e3).toISOString());
    if ((count ?? 0) >= 6) return json({ ok: false, motivo: 'espera' }, cors, 429);
    const { data: a } = await sb.from('bram_altas').select('codigo_hash, intentos, vence, estado').eq('mail', mail).maybeSingle();
    if (!a || !a.codigo_hash) { await registrar('verificar', 'sin-pedido'); return json({ ok: false, motivo: 'codigo' }, cors); }
    if (a.intentos >= 5 || (a.vence && new Date(a.vence) < new Date())) { await registrar('verificar', 'vencido'); return json({ ok: false, motivo: 'vencido' }, cors); }
    if (a.codigo_hash !== (await sha(mail + ':' + codigo))) {
      await sb.from('bram_altas').update({ intentos: a.intentos + 1 }).eq('mail', mail);
      await registrar('verificar', 'mal');
      return json({ ok: false, motivo: 'codigo' }, cors);
    }
    await sb.from('bram_altas').update({ estado: 'verificado', codigo_hash: null, t: new Date().toISOString() }).eq('mail', mail);
    await registrar('verificar', 'ok');
    return json({ ok: true }, cors);
  }

  return json({ ok: false, motivo: 'accion' }, cors, 400);
});
