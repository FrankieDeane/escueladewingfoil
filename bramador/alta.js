// Bramador — control antispam del registro (lo usan la web y la app).
// Habla con la función bramador-alta de Supabase. Ver supabase/functions/bramador-alta.
(function(){
  var FN = 'https://pfwazngwcvirdeyamvsd.supabase.co/functions/v1/bramador-alta';
  var cfg = null, ts = null, tsToken = '', tsId = null;

  function llamar(datos){
    return fetch(FN, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(datos)})
      .then(function(r){ return r.json().catch(function(){ return {ok: r.ok}; }); });
  }
  function config(){
    if (!cfg) cfg = llamar({accion: 'config'}).catch(function(){ return {}; });
    return cfg;
  }
  // Captcha invisible de Cloudflare: solo se carga si está prendido en el servidor.
  function captcha(caja){
    return config().then(function(c){
      if (!c.captcha || !caja) return;
      function pintar(){
        try {
          tsId = window.turnstile.render(caja, {sitekey: c.captcha, appearance: 'interaction-only', theme: 'auto', language: 'es',
            callback: function(t){ tsToken = t; }, 'expired-callback': function(){ tsToken = ''; }});
        } catch(e){}
      }
      if (window.turnstile) return pintar();
      if (!ts) {
        ts = new Promise(function(ok){
          var s = document.createElement('script');
          s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          s.async = true; s.onload = ok; s.onerror = ok; document.head.appendChild(s);
        });
      }
      return ts.then(function(){ if (window.turnstile) pintar(); });
    });
  }
  function reiniciarCaptcha(){ try { if (window.turnstile && tsId !== null) { tsToken = ''; window.turnstile.reset(tsId); } } catch(e){} }

  // d = {nombre, apellido, mail, origen, sitio (campo trampa), ms (tiempo desde que se abrió)}
  // Si el servidor no responde, se deja pasar (no trabamos a la gente real).
  function pedir(d){
    if (d.sitio) return Promise.resolve({ok: true, trampa: true}); // robot: éxito falso, no se manda nada
    var datos = {accion: 'pedir', nombre: d.nombre, apellido: d.apellido, mail: d.mail, origen: d.origen || '', sitio: '', ms: d.ms || 0, cf: tsToken};
    return llamar(datos).then(function(r){ if (!r.ok) reiniciarCaptcha(); return r; })
      .catch(function(){ return {ok: true, sinServidor: true}; });
  }
  function verificar(mail, codigo){
    return llamar({accion: 'verificar', mail: mail, codigo: codigo}).catch(function(){ return {ok: false, motivo: 'red'}; });
  }
  function mensaje(r){
    switch (r && r.motivo) {
      case 'nombre': return 'Poné tu nombre real.';
      case 'apellido': return 'Poné tu apellido completo.';
      case 'mail': return r.sugerencia ? '¿Quisiste decir ' + r.sugerencia + '?' : 'Ese mail no existe. Revisalo.';
      case 'desechable': return 'Usá tu mail de siempre, no uno temporal.';
      case 'espera': return 'Muchos intentos seguidos. Esperá 5 minutos y probá de nuevo.';
      case 'captcha': return 'No pudimos confirmar que sos una persona. Probá de nuevo.';
      case 'codigo': return 'El código no es correcto. Revisá el mail.';
      case 'vencido': return 'El código venció. Pedí uno nuevo.';
      case 'red': return 'No se pudo revisar. Revisá tu conexión y probá de nuevo.';
      default: return 'No se pudo enviar. Probá de nuevo.';
    }
  }
  window.BramAlta = {config: config, captcha: captcha, pedir: pedir, verificar: verificar, mensaje: mensaje};
})();
