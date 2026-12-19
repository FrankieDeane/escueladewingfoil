// TEMPORAL (solo deploy preview): diagnóstico de por qué el relevamiento de ML viene vacío. Se borra antes de mergear.
import { getMlToken, mlGet } from '../../scripts/ml-api.mjs';
import { BUSQUEDAS } from '../../scripts/ml-api-relevar.mjs';
export default async () => {
  const tok = await getMlToken('auto');
  const out = { tipo: tok.tipo };
  for (const b of BUSQUEDAS) {
    const r = await mlGet(`/products/search?status=active&site_id=MLA&q=${encodeURIComponent(b.q)}&limit=50`, tok.token);
    const res = (r.body && r.body.results) || [];
    out[b.q] = { status: r.status, total: r.body && r.body.paging && r.body.paging.total, n: res.length,
      muestra: res.slice(0, 6).map((x) => [x.id, x.domain_id, (x.name || '').slice(0, 50), !!x.buy_box_winner]) };
  }
  for (const id of ['MLA47443151', 'MLA52304817', 'MLA61768124']) {
    const p = await mlGet(`/products/${id}`, tok.token);
    const it = await mlGet(`/products/${id}/items?limit=5`, tok.token);
    out[id] = { prod: p.status, bb: !!(p.body && p.body.buy_box_winner), items: it.status, nItems: it.body && it.body.results ? it.body.results.length : null, err: it.ok ? null : it.text.slice(0, 160) };
  }
  return Response.json(out, { headers: { 'cache-control': 'no-store' } });
};
export const config = { path: '/api/ml-probe' };
