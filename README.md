# Querencia v2: juegos para parejas

**Conecta, ríe y juega en pareja.**

Una web adaptable a computadora, Android e iPhone, que se puede instalar como app. Es un sitio estático, sin servidor: se publica en Vercel o GitHub Pages y abre al instante.

Para publicarla paso a paso, sigue **[GUIA_GITHUB_VERCEL.md](GUIA_GITHUB_VERCEL.md)**. Para que las cuentas funcionen en cualquier dispositivo, sigue **[GUIA_BASE_DE_DATOS.md](GUIA_BASE_DE_DATOS.md)**.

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
| Qué tanto me conoces | **Los dos a la vez**: uno responde y el otro adivina | — |
| Preguntas profundas | 7 categorías | Suave · Medio · +18 |
| Ruleta de citas | Ruleta que elige entre las 100 citas | — |
| Reto del día | Uno nuevo cada día | Suave · Medio · +18 |
| Test de compatibilidad | **A la vez** en una pantalla o **en dos celulares** por enlace | — |
| Esto o aquello | **A la vez** o en dos celulares | Suave · Medio · +18 |
| ¿Quién es más probable? | Votan **a la vez** | Suave · Medio · +18 |
| Lenguajes del amor | Test **a la vez** | — |
| Termómetro de pasión | Deseos compartidos **a la vez** | Medio · +18 |
| Yo nunca nunca, Baraja Él & Ella, Ruleta del deseo, Dados del amor, Completa la frase, Dos verdades y una mentira, Trivia, Bomba pasional, Misión secreta | Por turnos | Varios |
| Duelo de reflejos, Carrera de toques | Pantalla dividida en un celular | — |

Mientras responden a la vez, las respuestas quedan ocultas hasta que los dos eligen, y aparecen frases divertidas como *"¿Cómo vas a elegir eso, Ana, si Luis no piensa lo mismo?"*. El modo **Frente a frente** gira la mitad de la pantalla para jugar con el celular entre los dos.

## Inicio de sesión

Al abrir la página aparece una pantalla dividida: la **foto a un lado y el formulario de usuario y contraseña al otro** (en celular, la foto arriba y el formulario abajo).

- Tiene las pestañas **Iniciar sesión** y **Crear cuenta**, y el botón **Entrar sin cuenta**.
- Cada cuenta guarda su propio progreso: nivel, racha, citas cumplidas, nombres y PIN del +18.
- La contraseña nunca se guarda en texto plano.
- Tras 5 intentos fallidos, la cuenta se bloquea 1 minuto.
- **Con base de datos (Supabase):** las cuentas y el progreso se guardan en la nube y sirven en cualquier dispositivo. Ver [GUIA_BASE_DE_DATOS.md](GUIA_BASE_DE_DATOS.md).
  - La contraseña se guarda con bcrypt y el bloqueo por intentos se controla en el servidor.
  - Sin conexión pueden seguir jugando: el progreso se sube solo cuando vuelve internet.
  - Si juegan en dos celulares, se conserva lo mejor de cada uno (más experiencia y todas las citas cumplidas).
- **Sin base de datos** (si `js/config.js` no tiene los datos de Supabase): las cuentas viven en el navegador del dispositivo donde se crearon.
- Para cerrar sesión: menú **Personalizar nombres** o el indicador de nivel, y luego **Cerrar sesión**.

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
js/base.js            Contenido heredado de la versión 1 (cartas, preguntas, 100 citas…)
js/extra.js           Contenido nuevo (frases divertidas, mini-retos, charlas, consejos…)
js/cloud.js           Conexión con la base de datos (Supabase)
js/config.js          Enlaces de descarga y datos de Supabase
supabase/schema.sql   Script de la base de datos (se pega en Supabase)
.github/workflows/    Tarea que mantiene activa la base de datos gratuita
img/                  Fotografías
icons/                Íconos de la app
manifest.webmanifest  Instalación como app
sw.js                 Uso sin conexión
vercel.json           Cabeceras para Vercel
```

## Probar en tu computadora

```bash
npx serve .
```

O, con Python:

```bash
python3 -m http.server 8080
```

## Publicar en Render (Static Site)

Querencia v2 no tiene servidor: en Render debe ser un **Static Site**, no un Web Service. Los Static Site son gratis y no se duermen.

1. En Render toca **New +** y luego **Static Site**, y elige este repositorio.
2. Deja vacíos **Build Command** y **Root Directory**, y en **Publish Directory** escribe `.`
3. También puedes usar **New +** y luego **Blueprint**: `render.yaml` ya describe el sitio estático.
4. Cuando el sitio nuevo funcione, borra o suspende el Web Service anterior (el de `node server.js`).
