// Carga los documentos de demostración en la instalación local. Necesita Node 20 o superior:
//   node demo/cargar.mjs [usuario] [contraseña]
// Sin argumentos usa el usuario de ejemplo de Keycloak. Los que ya están cargados no se repiten.
import { readdir, readFile } from 'node:fs/promises';

const API = process.env.API_URL ?? 'http://localhost:3000/api/v1';
const KEYCLOAK = process.env.KEYCLOAK_URL ?? 'http://localhost:8080';
const [username = 'standard_user', password = 'User123!'] = process.argv.slice(2);
const folder = new URL('./documentos/', import.meta.url);
const TYPES = {
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};
const DOCUMENTS = [
  ['politica-de-vacaciones.txt', 'Política de vacaciones y licencias', 'demo,personas'],
  ['guia-de-ingreso.docx', 'Guía de ingreso', 'demo,personas'],
  ['manual-de-seguridad-informatica.txt', 'Manual de seguridad informática', 'demo,sistemas'],
];

async function request(url, options) {
  const response = await fetch(url, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`${response.status}: ${body.error_description ?? body.message ?? 'sin detalle'}`);
  }
  return body;
}

async function main() {
  const { access_token: token } = await request(
    `${KEYCLOAK}/realms/KnowledgeFlow/protocol/openid-connect/token`,
    {
      method: 'POST',
      body: new URLSearchParams({
        client_id: 'knowledgeflow-frontend',
        grant_type: 'password',
        username,
        password,
      }),
    },
  );
  const headers = { Authorization: `Bearer ${token}` };
  const { id: me } = await request(`${API}/auth/me`, { headers });
  const list = async () =>
    (await request(`${API}/documents?tag=demo&limit=100`, { headers })).data.filter(
      (item) => item.ownerId === me,
    );

  const existing = new Set((await list()).map((item) => item.fileName));
  const files = new Set(await readdir(folder));
  for (const [name, title, tags] of DOCUMENTS) {
    if (existing.has(name)) {
      console.log(`Ya estaba: ${title}`);
      continue;
    }
    if (!files.has(name)) throw new Error(`Falta el archivo ${name}`);
    const form = new FormData();
    const type = TYPES[name.split('.').pop()];
    form.set('file', new Blob([await readFile(new URL(name, folder))], { type }), name);
    form.set('title', title);
    form.set('tags', tags);
    await request(`${API}/documents`, { method: 'POST', headers, body: form });
    console.log(`Subido: ${title}`);
  }

  console.log('Procesando...');
  for (let attempt = 0; attempt < 60; attempt++) {
    const items = await list();
    if (items.every((item) => item.status === 'READY' || item.status === 'FAILED')) {
      for (const item of items) {
        console.log(`${item.status === 'READY' ? 'Listo' : 'Falló'}: ${item.title}`);
        if (item.processingError) console.log(`  ${item.processingError}`);
      }
      if (items.some((item) => item.status === 'FAILED')) process.exitCode = 1;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error('Siguen en proceso después de dos minutos. Se pueden mirar en la aplicación.');
}

main().catch((error) => {
  console.error(`No se pudieron cargar los documentos. ${error.message}`);
  process.exitCode = 1;
});
