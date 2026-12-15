/* Registro de erros (apoio a testes), contador de violações de CSP e carga não bloqueante da fonte.
   Arquivo externo porque a CSP proíbe script inline. */
(function () {
  /* defesa contra moldura (clickjacking): dentro de iframe de outro site a página não aparece nem inicia */
  var emMoldura = false;
  try { emMoldura = window.top !== window.self; } catch (e) { emMoldura = true; }
  if (emMoldura) {
    try { document.documentElement.hidden = true; } catch (e) { /* ok */ }
    try { if (typeof window.stop === 'function') window.stop(); } catch (e) { /* ok */ }
    window.Escala = window.Escala || {};
    window.Escala.bloqueado = true;
  }
  // registro limitado: no máx. 40 entradas e 4.000 caracteres (as mais antigas saem)
  var linhas = [];
  function reg(t) {
    var e = document.getElementById('erro-js');
    if (!e) { e = document.createElement('div'); e.id = 'erro-js'; e.hidden = true; (document.body || document.documentElement).appendChild(e); }
    linhas.push(String(t).slice(0, 300));
    if (linhas.length > 40) linhas.splice(0, linhas.length - 40);
    var tx = linhas.join('\n');
    while (tx.length > 4000 && linhas.length > 1) { linhas.shift(); tx = linhas.join('\n'); }
    e.textContent = tx + '\n';
  }
  window.__csp = 0;
  document.addEventListener('securitypolicyviolation', function (ev) {
    window.__csp++;
    reg('csp: ' + ev.violatedDirective + ' ' + String(ev.blockedURI).slice(0, 80));
  });
  window.onerror = function (m, s, l, c) {
    reg(m + ' @' + String(s).split('/').pop() + ':' + l + ':' + c);
    if (window.__aoErro) window.__aoErro();
  };
  window.addEventListener('unhandledrejection', function (ev) {
    reg('promise: ' + (ev.reason && ev.reason.message || ev.reason));
    if (window.__aoErro) window.__aoErro();
  });
})();
