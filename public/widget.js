/*
 * Widget web de Nexo CRM — pega esto en tu sitio (antes de </body>):
 *   <script src="https://nexo-crm-woad.vercel.app/widget.js" async></script>
 * Abre el Chatbot del CRM en una ventana flotante. Sin claves expuestas.
 */
(function () {
  if (document.getElementById('nexo-widget-btn')) return;

  var origin = 'https://nexo-crm-woad.vercel.app';
  try {
    var actual = document.currentScript && document.currentScript.src;
    if (actual) origin = new URL(actual).origin;
  } catch (e) { /* se usa el origen por defecto */ }

  var btn = document.createElement('button');
  btn.id = 'nexo-widget-btn';
  btn.type = 'button';
  btn.textContent = 'Chat';
  btn.style.cssText = [
    'position:fixed', 'right:18px', 'bottom:18px', 'z-index:2147483000',
    'border:0', 'border-radius:999px', 'padding:12px 20px', 'cursor:pointer',
    'background:#0f2a44', 'color:#fff', 'font:600 15px system-ui,sans-serif',
    'box-shadow:0 8px 24px rgba(15,42,68,.35)',
  ].join(';');

  var frame = document.createElement('iframe');
  frame.id = 'nexo-widget-frame';
  frame.title = 'Chat de Nexo CRM';
  frame.src = origin + '/?vista=chatbot';
  frame.style.cssText = [
    'position:fixed', 'right:18px', 'bottom:76px', 'z-index:2147483000',
    'width:min(390px,92vw)', 'height:min(560px,78vh)', 'border:0',
    'border-radius:14px', 'box-shadow:0 16px 48px rgba(15,42,68,.35)',
    'background:#fff', 'display:none',
  ].join(';');

  btn.addEventListener('click', function () {
    var abierto = frame.style.display !== 'none';
    frame.style.display = abierto ? 'none' : 'block';
    btn.textContent = abierto ? 'Chat' : 'Cerrar chat';
  });

  document.body.appendChild(btn);
  document.body.appendChild(frame);
})();
