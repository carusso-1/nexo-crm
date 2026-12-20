const fs = require('node:fs');
const path = require('node:path');
// El package.json raíz es type:module (Vite). El build de pruebas del servidor
// es CommonJS, así que su carpeta lleva su propio package.json.
const dir = path.join(__dirname, '..', 'dist-server');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2) + '\n');
