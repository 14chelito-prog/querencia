# Guía: publicar Querencia con GitHub y Vercel

Querencia es un **sitio estático**: solo archivos HTML, CSS, JavaScript e imágenes, que Vercel sirve **al instante, sin esperar a que "despierte"** como pasaba en Render. Las cuentas, los códigos, las compras y el contenido de los juegos viven en la base de datos de Supabase: después de publicar, sigan **GUIA_BASE_DE_DATOS.md** (es obligatoria; sin ella la página muestra "Falta conectar la base de datos").

Tiempo estimado: 10 minutos. No necesitas instalar nada.

---

## 1. Crear una cuenta en GitHub

1. Entra a <https://github.com> y toca **Sign up**.
2. Crea tu usuario y confirma tu correo.

## 2. Crear el repositorio

1. Ya dentro de GitHub, toca el botón **+** (arriba a la derecha) y luego **New repository**.
2. En **Repository name** escribe `querencia`.
3. Elige **Public** o **Private** (las dos opciones funcionan con Vercel).
4. **No** marques "Add a README". Toca **Create repository**.

## 3. Subir los archivos

### Opción A: desde el navegador (la más fácil)

1. Descomprime `querencia-v2.zip` en tu computadora.
2. En la página del repositorio recién creado, toca el enlace **uploading an existing file**.
3. Abre la carpeta descomprimida, selecciona **todo su contenido** (no la carpeta en sí, sino lo que hay dentro: `index.html`, `css`, `js`, `img`, `icons`, etc.) y arrástralo a la página.
4. Espera a que suban todos los archivos. Abajo, en **Commit changes**, toca el botón verde **Commit changes**.

> Verifica que `index.html` quede en la raíz del repositorio (en la primera pantalla), no dentro de otra carpeta.

### Opción B: con Git (si ya lo usas)

```bash
cd querencia-v2
git init
git add .
git commit -m "Querencia v2"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/querencia.git
git push -u origin main
```

## 4. Publicar en Vercel

1. Entra a <https://vercel.com> y toca **Sign Up**. Elige **Continue with GitHub** (así quedan conectados).
2. Toca **Add New…** y luego **Project**.
3. En la lista aparece tu repositorio `querencia`: toca **Import**.
   - Si no aparece, toca **Adjust GitHub App Permissions** y dale acceso al repositorio.
4. En la configuración:
   - **Framework Preset:** `Other`
   - **Root Directory:** `./` (déjalo como está)
   - **Build Command:** déjalo vacío
   - **Output Directory:** déjalo vacío
5. Toca **Deploy**. En unos 20 segundos verás el mensaje de felicitaciones.
6. Toca **Continue to Dashboard** y luego **Visit**. Tu app ya está en línea, con una dirección como `https://querencia-xxxx.vercel.app`.

## 5. Cambiar el nombre de la dirección (opcional)

1. En Vercel, entra a tu proyecto, luego **Settings** y después **Domains**.
2. Puedes cambiar la dirección por otra libre que termine en `.vercel.app`, por ejemplo `querencia-juegos.vercel.app`.
3. Si compraste un dominio propio (por ejemplo `querencia.app`), agrégalo ahí y sigue las instrucciones de DNS que te muestra Vercel.

## 6. Actualizar la app

Cada vez que cambies un archivo en GitHub (subiendo uno nuevo o editándolo con el lápiz), Vercel vuelve a publicar **solo** en segundos. No tienes que hacer nada más.

## 7. Instalar en el celular (el botón "Descargar")

La app es instalable (PWA). Una vez publicada en Vercel:

- **Android (Chrome):** el botón **Descargar** muestra el aviso de instalación. Si no aparece, usen el menú de tres puntos y luego **Instalar app**.
- **iPhone (Safari):** botón **Compartir**, luego **Agregar a pantalla de inicio**.
- **Computadora (Chrome o Edge):** el ícono de instalar en la barra de direcciones.

Queda con su ícono, se abre a pantalla completa y funciona sin conexión.

> La instalación solo funciona con `https`, y Vercel lo activa automáticamente.

### ¿Quieres además un archivo APK para Android?

Si generaste un APK (por ejemplo con la versión anterior y su flujo de GitHub Actions, o con [PWABuilder](https://www.pwabuilder.com) usando la dirección de Vercel):

1. Renómbralo como `querencia.apk`.
2. Súbelo a la carpeta `downloads/` del repositorio.
3. Listo: el botón **Android** lo descargará directamente.

Si prefieres alojarlo en otro lugar (por ejemplo en un *Release* de GitHub), pon el enlace en `js/config.js`, en `window.QUERENCIA_APK`.

## 8. Jugar en dos celulares

No hace falta servidor. En los tests (compatibilidad, esto o aquello), elijan **Cada uno en su celular**:

1. Uno responde y toca **Copiar** o **Enviar por WhatsApp**.
2. La pareja abre el enlace, responde las mismas preguntas y ve el resultado.
3. Puede devolverle el enlace del resultado al primero.

## 9. Cuentas en cualquier dispositivo (opcional)

Para que una cuenta creada en un celular también funcione en otro, activa la base de datos gratuita siguiendo **GUIA_BASE_DE_DATOS.md**. Son unos 10 minutos.

## Problemas frecuentes

| Problema | Solución |
|---|---|
| Vercel muestra **404** | `index.html` quedó dentro de una subcarpeta. Muévelo a la raíz o, en **Settings** y luego **General**, cambia **Root Directory** a esa carpeta. |
| No se ven las fotos | Revisa que la carpeta `img/` se haya subido completa y con los nombres en minúsculas. |
| Veo la versión anterior | Recarga la página dos veces (la app guarda una copia para funcionar sin conexión). |
| No aparece "Instalar" | Ábrela en Chrome (Android) o Safari (iPhone), no dentro de WhatsApp o Instagram. |

## ¿Y GitHub Pages?

También funciona: en el repositorio ve a **Settings**, luego **Pages**, elige **Deploy from a branch**, rama `main` y carpeta `/ (root)`. Vercel es más rápido para actualizar y da mejores direcciones, por eso es la opción recomendada.
