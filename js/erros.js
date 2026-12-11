/* Registro de erros (apoio a testes), contador de violações de CSP e carga não bloqueante da fonte.
   Arquivo externo porque a CSP proíbe script inline. */
(function () {
  function reg(t) {
    var e = document.getElementById('erro-js');
    if (!e) { e = document.createElement('div'); e.id = 'erro-js'; e.hidden = true; (document.body || document.documentElement).appendChild(e); }
    e.textContent += t + '\n';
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
