# Margen · Cuaderno para la PAU

Plataforma de estudio en castellano y catalán. La portada es estática. El aula carga Markdown y KaTeX bajo demanda al entrar. Una API Node en Vercel autentica cada operación privada con Supabase Auth y conserva los datos en PostgreSQL. Las cuotas se reservan en SQL antes de llamar al proveedor. Stripe gestiona tarjetas y renovaciones en su propia interfaz.

## Despliegue en Vercel

1. Crea un proyecto de Supabase para el entorno de pruebas. Guarda la URL del proyecto, la clave legacy `anon` y la clave privada legacy `service_role` desde Project Settings → API Keys. Abre SQL Editor y ejecuta primero [schema.sql](schema.sql) y después [billing-extra.sql](billing-extra.sql) en esa base nueva. La aplicación accede a las tablas exclusivamente desde el servidor. [Claves de Supabase](https://supabase.com/docs/guides/api/api-keys)
2. En Authentication, habilita Email y el alta de usuarios. En las plantillas **Magic Link** y **Confirm signup**, incluye el código de un solo uso con `{{ .Token }}` en el cuerpo. Configura un proveedor SMTP con remitente verificado para enviar a estudiantes externos. Usa los límites de envío de Supabase y del proveedor SMTP. El mismo flujo de correo permite volver a entrar al perder la sesión. [Acceso con código](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
3. En Vercel selecciona **Add New → Project**, conecta GitHub e importa **fulanitoivan/WEBS** desde la rama que contiene la implementación. Usa el directorio raíz, el preset **Other** y Node.js 24. El repositorio incluye comando de compilación, salida estática y funciones en vercel.json. Asigna un dominio estable al proyecto. [Importar Git](https://vercel.com/docs/git)
4. En **Settings → Environment Variables** copia los nombres de [.env.example](.env.example). Configura `APP_URL` con el origen exacto del entorno, por ejemplo `https://tu-proyecto.vercel.app`. Añade `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`. Configura también ese dominio como Site URL en Supabase Auth. Cada entorno necesita un origen coherente con la URL usada por el navegador. Usa una base separada para previews.
5. Conecta el proyecto de OpenAI y elige un modelo habilitado siguiendo [IA.md](IA.md). Configura Stripe en modo de prueba siguiendo [PAGOS.md](PAGOS.md). El precio y la moneda provienen del precio mensual identificado por `STRIPE_PRICE_ID`. El secreto del webhook corresponde a **ese destino y entorno**.
6. Ejecuta **Deploy** o **Redeploy** después de cambiar variables. Abre la portada y el aula desde el móvil. Registra dos cuentas de prueba, completa el onboarding, cambia de asignatura e idioma, guarda un plan y mueve una tarea. Cierra sesión y comprueba la persistencia y el aislamiento entre ambas cuentas. Envía cinco consultas en la cuenta gratuita y verifica que la sexta indica cuándo vuelve a estar disponible. Comprueba los eventos de Stripe, la cancelación y el borrado en un entorno de prueba antes de abrir la aplicación.
7. Para el lanzamiento, la entidad operadora debe facilitar su contacto, información sobre tratamiento de datos, condiciones de compra, canal de incidencias del tutor y los datos de facturación reales. Verifica los límites de Vercel, base de datos, correo e IA para el volumen previsto. Los intentos de chat admitidos consumen cuota incluso si la respuesta se interrumpe. La práctica y el plan son orientativos.

## Desarrollo local

Desde la raíz, con Node 24, ejecuta:

```sh
npm ci
cp .env.example .env.local
npm test
npm run dev
```

Completa .env.local con credenciales de pruebas. El servidor escucha en http://localhost:3000. Sin configurar servicios, puedes explorar la portada y el formulario de acceso. El servidor muestra un error de configuración al solicitar el correo. Para probar webhooks locales usa el reenvío de Stripe CLI descrito en su documentación y el secreto de esa sesión.

## Pruebas y alcance

`npm test` comprueba cookies y registro por código con transporte sustituido, propiedad del perfil, aislamiento, planificador, cuotas con PostgreSQL embebido, moderación, interrupciones, Checkout y sincronización de Stripe. `npm run build` genera la web y las fuentes tipográficas en dist. Las pruebas unitarias no envían correos, no generan gastos y no sustituyen las pruebas externas del paso 6.

## Inicio de sesión con Google

En Google Cloud Console, crea un cliente OAuth para aplicación web. Añade como URI de redirección autorizada `https://<project-ref>.supabase.co/auth/v1/callback`. En Supabase → Authentication → Sign In / Providers → Google, activa el proveedor y copia el Client ID y Client Secret de Google. En Supabase → URL Configuration, pon `https://<dominio-publico>/aula.html` como URL del sitio y autoriza ese dominio. El botón de Margen inicia el OAuth desde el servidor de Supabase y la sesión resultante se guarda en cookies HttpOnly. Para pruebas con personas menores de edad, configura la pantalla OAuth como aplicación de prueba y permite únicamente las cuentas de prueba necesarias. La consola de Google debe quedar a cargo de la persona adulta responsable del proyecto.
