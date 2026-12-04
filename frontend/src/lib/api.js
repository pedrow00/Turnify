/**
 * Cliente HTTP de Turnify. Siempre manda la cookie de sesion y convierte las
 * respuestas de error en ApiError con status, code y errores por campo.
 *
 * Cuando el backend avisa que la sesion expiro (401) o que hay que cambiar la
 * contrasena temporal (403 DEBE_CAMBIAR_PASSWORD), se emite un evento que
 * escucha AuthContext para redirigir.
 */
const BASE = `${(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')}/api`;

export class ApiError extends Error {
  constructor(message, { status, code, campos, data } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.campos = campos ?? {};
    this.data = data ?? {};
  }
}

export const AUTH_EVENT = 'turnify:auth';

const construirUrl = (path, params) => {
  const url = `${BASE}${path}`;
  if (!params) return url;
  const qs = new URLSearchParams();
  for (const [clave, valor] of Object.entries(params)) {
    if (valor === undefined || valor === null || valor === '') continue;
    qs.set(clave, Array.isArray(valor) ? valor.join(',') : String(valor));
  }
  const texto = qs.toString();
  return texto ? `${url}?${texto}` : url;
};

async function request(method, path, { body, params, silencioso = false } = {}) {
  let response;
  try {
    response = await fetch(construirUrl(path, params), {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('No se pudo conectar con el servidor. Revisá tu conexión.', { status: 0 });
  }

  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;

  const error = new ApiError(data.error || `Error ${response.status}`, {
    status: response.status,
    code: data.code,
    campos: data.campos,
    data,
  });

  const esLogin = path === '/auth/login';
  if (!silencioso && !esLogin && (response.status === 401 || error.code === 'DEBE_CAMBIAR_PASSWORD')) {
    window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: { status: response.status, code: error.code, message: error.message } }));
  }
  throw error;
}

export const api = {
  get: (path, params, opciones) => request('GET', path, { params, ...opciones }),
  post: (path, body, opciones) => request('POST', path, { body: body ?? {}, ...opciones }),
  put: (path, body, opciones) => request('PUT', path, { body: body ?? {}, ...opciones }),
  del: (path, opciones) => request('DELETE', path, opciones),
};
