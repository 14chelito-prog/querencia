# Querencia v2: juegos para parejas

**Conecta, ríe y juega en pareja.**

Una web adaptable a computadora, Android e iPhone, que se puede instalar como app. Es un sitio estático (Vercel) con base de datos en Supabase: cuentas con usuario y PIN, códigos de acceso, compras por QR o tarjeta y panel de administración.

1. Publicar: **[GUIA_GITHUB_VERCEL.md](GUIA_GITHUB_VERCEL.md)**.
2. Conectar la base de datos (obligatorio): **[GUIA_BASE_DE_DATOS.md](GUIA_BASE_DE_DATOS.md)**.
3. Administrar códigos, compras y usuarios: **[GUIA_ADMIN.md](GUIA_ADMIN.md)**.

## Secciones

1. **Hero:** foto a todo lo ancho con degradado ciruela, "Empezar a jugar" y "Sorpréndenos".
2. **Cómo funciona:** pantalla dividida (foto a la izquierda, texto a la derecha), contadores en vivo de turno, racha y rondas, y personalización de nombres.
3. **Juegos:** cuadrícula bento con Verdad o Reto (destacado), Qué tanto me conoces, Preguntas profundas, Ruleta de citas y Reto del día, más el Test de compatibilidad y otros 15 juegos.
4. **Muro de ideas:** mampostería al estilo Pinterest con 100 citas, 36 mini-retos y 30 temas de charla, filtros y botón para marcar como hecho.
5. **Guía nocturna:** diseño editorial con cita destacada, ritual de ambiente y consejos que se van rotando.

## Juegos (21)

| Juego | Modo | Niveles |
|---|---|---|
| Verdad o Reto | Por turnos, cartas según género, comodines y penitencias | Suave · Medio · +18 |
| Qué tanto me conoces | Uno responde y el otro adivina: **por turnos** o **en dos celulares** | — |
| Preguntas profundas | 7 categorías | Suave · Medio · +18 |
| Ruleta de citas | Ruleta que elige entre las 100 citas | — |
| Reto del día | Uno nuevo cada día | Suave · Medio · +18 |
| Test de compatibilidad | **Por turnos** en un celular o **en dos celulares** con sala | — |
| Esto o aquello | Por turnos o en dos celulares | Suave · Medio · +18 |
| ¿Quién es más probable? | Votan en secreto, por turnos o en dos celulares | Suave · Medio · +18 |
| Lenguajes del amor | Test por turnos o en dos celulares | — |
| Termómetro de pasión | Deseos compartidos, por turnos o en dos celulares | Medio · +18 |
| Yo nunca nunca, Baraja Él & Ella, Ruleta del deseo, Dados del amor, Completa la frase, Dos verdades y una mentira, Trivia, Bomba pasional, Misión secreta | Por turnos | Varios |
| Duelo de reflejos, Carrera de toques | Pantalla dividida en un celular | — |

Los tests se juegan de dos formas:

- **Un celular, por turnos:** una sola pantalla. Responde uno, aparece "Pasa el celular a…" y responde el otro. La primera respuesta queda oculta hasta que los dos eligen; luego se ven las dos respuestas y la frase de esa pregunta.
- **Dos celulares, en vivo:** uno toca *Crear sala* y le pasa el código (o el enlace `?sala=CODIGO`) a su pareja. Los dos ven la misma pregunta, cada uno responde en su celular y, al responder ambos, los dos ven al mismo tiempo las respuestas y la misma frase divertida, como *"¿Cómo vas a elegir eso, Ana, si Luis no piensa lo mismo?"*. Al final ven el mismo resultado y pueden jugar otra vez juntos. Las salas viven en Supabase (tabla `q_rooms`) y se borran solas a los 2 días.

## Acceso, compras y administración

Al abrir la página aparece una pantalla dividida: la **foto a un lado y el acceso al otro** (en celular, la foto arriba).

- **Iniciar sesión** con usuario y **PIN** de 4 a 8 números. No hay entrada sin cuenta.
- **Tengo un código:** la única forma de crear una cuenta es canjeando un código (`QRN-XXXX-XXXX-XXXX`).
- **Comprar acceso:** elegir plan, pagar con **QR** o con **tarjeta de banco habilitada para compras por internet** (enlace de pago de su banco o pasarela), enviar el comprobante y consultar el pedido. Cuando el administrador aprueba el pago, el código aparece en **Consultar mi pedido**.
- **Mi cuenta** (ícono de persona): plan, vencimiento, canjear código, cambiar PIN y cerrar sesión.
- **Panel de administración** (zeus): resumen, usuarios, generar y anular códigos, aprobar compras, planes y precios, QR y enlace de pago, anuncio y registro de actividad.
- Cuentas iniciales: **zeus** (superadministrador) y **eris** (usuaria con acceso total sin vencimiento), PIN **1234**. Cámbienlos el primer día.
- Planes: **acceso total** (con +18) o **básico** (sin +18), por días o de por vida.

### Seguridad

- PIN con bcrypt, sesiones guardadas como hash, bloqueo progresivo por cuenta (1, 5, 15, 60 min y 6 h) y límites por IP.
- El contenido de los juegos **no se publica en la página**: lo entrega la base de datos solo a cuentas con acceso vigente (y el +18 solo con acceso total). `.vercelignore` deja fuera de Vercel `js/base.js`, `js/extra.js`, `supabase/` y las guías.
- Tablas cerradas a la clave pública; cada acción de administración se comprueba en la base de datos. Sesiones de administrador de 12 horas.
- Encabezados de seguridad (CSP, anti-clickjacking, HTTPS obligatorio, permisos del navegador) en `vercel.json`.
- Sin conexión pueden seguir jugando con la copia guardada si ya entraron antes en ese dispositivo; el progreso se sube cuando vuelve internet.

## Otros detalles

- **Niveles y rangos:** experiencia por cada carta, cita y reto, con 7 rangos (de Chispa a Leyenda del amor) y racha diaria.
- **Nivel +18:** requiere confirmar la mayoría de edad y crear un PIN de 4 números, que se guarda cifrado (SHA-256) en el dispositivo.
- **Descargar:** instalación como app en Android, iPhone y computadora. Si colocas `downloads/querencia.apk`, el botón de Android lo descarga directamente.
- **Sin emojis:** solo íconos SVG y fotografías reales (Unsplash, licencia libre).

## Estructura

```
index.html            Página (5 secciones)
css/styles.css        Estilos (crema #FFF9F5, coral #FF5E7E, ciruela #2D1B2E; Inter y Playfair Display)
js/app.js             Lógica de juegos, muro, guía, progreso y descarga
js/acceso.js          Inicio de sesión, "Tengo un código", compras, Mi cuenta
js/admin.js           Panel de administración
js/cloud.js           Conexión con la base de datos (Supabase)
js/config.js          Enlaces de descarga y datos de Supabase
js/base.js, extra.js  Contenido de los juegos (NO se publica: va a la base de datos)
supabase/instalar.sql Script completo para pegar en Supabase (esquema + contenido)
supabase/esquema.sql  Tablas, funciones y seguridad (parte de instalar.sql)
herramientas/         generar-sql.mjs: regenera instalar.sql si cambian las cartas
.vercelignore         Lo que no se publica en Vercel
.github/workflows/    Tarea que mantiene activa la base de datos gratuita
img/                  Fotografías
icons/                Íconos de la app
manifest.webmanifest  Instalación como app
sw.js                 Uso sin conexión
vercel.json           Cabeceras para Vercel
```

## Si cambian las cartas

Editen `js/base.js` o `js/extra.js`, ejecuten:

```bash
node herramientas/generar-sql.mjs
```

y peguen otra vez `supabase/instalar.sql` en el **SQL Editor** de Supabase.

## Render

La página se publica en **Vercel**. Si todavía tienen un sitio en Render, apáguenlo: Render no lee `.vercelignore` y publicaría el contenido de los juegos.
