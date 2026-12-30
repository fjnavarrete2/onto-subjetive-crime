// Punto único de configuración de la URL del backend.
//
// Prioridad:
//   1. VITE_API_URL, si está definida en el entorno (despliegues, proxy, HTTPS).
//   2. El mismo host desde el que se sirve el frontend, puerto 8000.
//
// El respaldo evita que la aplicación quede en blanco al abrirla desde otra
// máquina: 'localhost' escrito a mano apunta al equipo del cliente, no al
// servidor.
export const API_URL =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`;
