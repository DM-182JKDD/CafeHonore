# Integración de backend

`public/config.json` configura la conexión en tiempo de ejecución:

```json
{
  "apiBaseUrl": "/api/v1",
  "tenantId": "9cdc243c-ba68-416b-868d-9ab0556948d5"
}
```

- `apiBaseUrl`: URL base de `ApiLealtad` (por defecto `/api/v1`, reenviada en desarrollo mediante `proxy.conf.json` hacia `http://localhost:5000`).
- `tenantId`: UUID del inquilino aprovisionado en `ApiLealtad` mediante `POST /api/v1/auth/bootstrap`. Este archivo no debe contener credenciales ni secretos.

## Conexión local

El proyecto `ApiLealtad` se ejecuta por separado en `http://localhost:5000`. Para development, el servidor de Angular reenvía `/api` hacia esa dirección; no hace falta publicar CORS ni una URL absoluta.

El inquilino aprovisionado en la base local de SQL Server Express es `9cdc243c-ba68-416b-868d-9ab0556948d5` y su cuenta de prueba es `owner@example.test` / `Dev-Pass-2026!` (14 caracteres, dentro del límite del formulario del portal). Son credenciales exclusivas de desarrollo: no las uses en un entorno público. El saldo y los catálogos comienzan vacíos porque la API no genera datos de ejemplo; deben cargarse mediante un proceso de aprovisionamiento confiable.

Si se aprovisiona otro inquilino, actualiza `tenantId` en `public/config.json` con el UUID devuelto por el bootstrap. Para desplegar, publica `config.json` junto al sitio y asegúrate de que el reverse proxy envíe `/api/v1` a la API; `apiBaseUrl` también admite una URL absoluta HTTPS.

## Endpoints consumidos (`ApiLealtad`)

| Operación | Endpoint | Notas |
| --- | --- | --- |
| Acceso | `POST /api/v1/auth/login` | Envía `{ tenantId, email, password }`; recibe `{ accessToken, tokenType, expiresAtUtc }` |
| Salida | `POST /api/v1/auth/logout` | Requiere `Authorization: Bearer <token>` |
| Perfil (consulta) | `GET /api/v1/me/profile` | Requiere token Bearer |
| Perfil (edición) | `PUT /api/v1/me/profile` | Actualiza nombre, apellido, dirección, teléfonos y correo |
| Contraseña | `PUT /api/v1/me/password` | Requiere contraseña actual y nueva (12–17 caracteres en el formulario del portal); revoca sesiones activas |
| Puntos | `GET /api/v1/me/points` | Devuelve saldo actual y etiqueta de unidad (`unitLabel`) |
| Movimientos | `GET /api/v1/me/movements` | Paginación (`page`, `pageSize`) y filtro UTC (`from`, `to`) |
| Establecimientos | `GET /api/v1/establishments` | Catálogo activo del tenant |
| Premios | `GET /api/v1/rewards` | Recompensas activas del tenant |

El formulario de `Contáctenos` conserva `POST contact` en `ApiService`; `ApiLealtad` no implementa aún un endpoint público de contacto.
