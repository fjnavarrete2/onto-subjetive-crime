import { API_URL } from './config';

// Traduce un error de axios a un mensaje que identifique la causa real.
//
// Un 4xx no es un fallo de conexión: distinguirlos evita diagnosticar como
// "servidor caído" lo que en realidad es una petición mal formada (por
// ejemplo, un campo obligatorio que el frontend ha dejado de enviar).
export function describirError(err) {
  const estado = err?.response?.status;

  if (!estado) {
    return `No se pudo contactar con el servidor (${API_URL}). ` +
           `Comprueba que el backend está levantado. Detalle: ${err?.message ?? 'desconocido'}`;
  }

  const detalle = err.response?.data?.detail;
  const texto = Array.isArray(detalle)
    ? detalle.map(d => `${d.loc?.join('.')}: ${d.msg}`).join('; ')
    : (detalle ?? err.response?.statusText ?? '');

  if (estado === 422) {
    return `La petición no es válida (422). Faltan campos o tienen un tipo incorrecto: ${texto}`;
  }
  return `El servidor respondió con un error ${estado}. ${texto}`;
}
