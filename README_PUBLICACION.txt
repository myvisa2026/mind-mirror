MIND / MIRROR — PAQUETE CON INTEGRACIÓN PAYPAL (BASE DE PRODUCCIÓN)

QUÉ SE HA CONSTRUIDO
- Cuestionario web existente.
- Backend Node.js/Express.
- Creación de una orden PayPal de USD 1 por cada sesión.
- Captura y comprobación server-side: estado COMPLETED, moneda USD y valor exacto 1.00.
- Endpoint webhook que verifica la firma con el endpoint oficial de PayPal.
- Desbloqueo del informe después de confirmar el pago en el servidor.

PASOS DE PUBLICACIÓN
1. Crear una REST App en PayPal Developer y obtener Client ID y Secret de LIVE.
2. Subir esta carpeta a un hosting que ejecute Node.js (Render, Railway, VPS u otro).
3. Configurar las variables de entorno del archivo .env.example en el panel del hosting. Nunca publicar el Secret.
4. Definir BASE_URL con el dominio HTTPS real.
5. En PayPal Developer, registrar el webhook HTTPS:
   https://TU-DOMINIO/api/paypal-webhook
   Suscribir PAYMENT.CAPTURE.COMPLETED, PAYMENT.CAPTURE.DENIED, PAYMENT.CAPTURE.REFUNDED y PAYMENT.CAPTURE.REVERSED.
6. Copiar el Webhook ID a PAYPAL_WEBHOOK_ID.
7. Hacer pruebas primero con PAYPAL_ENV=sandbox y credenciales sandbox. Solo después pasar a live.
8. Verificar una compra real de USD 1 y comprobar que el informe solo se abre tras captura completada.

LIMITACIÓN QUE NO DEBE OCULTARSE
La orden y las respuestas del cuestionario se guardan en memoria del proceso. Esto sirve para pruebas y una demostración en una sola instancia, pero NO es una configuración final robusta: al reiniciar el servidor o escalar a varias instancias se puede perder la sesión. Antes de campañas o volumen real, conectar una base de datos persistente (PostgreSQL/Supabase) y guardar el ID de orden, respuestas y estado de pago. También implementar expiración de sesiones, idempotencia y correo/descarga del informe.

IMPORTANTE
El enlace de pago fijo que ya creó en PayPal queda conservado en el historial, pero esta integración usa PayPal Orders API para asociar cada pago a una sesión de cuestionario y validar exactamente el importe. Necesita REST App credentials; el link fijo no permite asociar de forma segura cada comprador con sus respuestas.

PRUEBA LOCAL
- Instale Node.js 20 o superior.
- En esta carpeta ejecute: npm install
- Copie .env.example a .env y rellene credenciales sandbox.
- Ejecute: npm start
- Abra http://localhost:3000
