# 💞 Querencia · *El juego de ser dos*

Listo para publicarse **únicamente en Render** desde **GitHub**, con página minimalista de descarga y soporte completo para **2 celulares a distancia**.

---

## 🔐 Acceso al juego

- **Usuario predeterminado:** `zeus`
- **Contraseña / PIN:** `1234`

Para jugar en **2 celulares a distancia**, un teléfono inicia sesión con `zeus` (`1234`) y el otro crea su propia cuenta pulsando **“¿Nuevos aquí? Crear cuenta”**.

---

## 🚀 Publicar en GitHub y Render (todo en un solo lugar)

### Paso 1: Subir el proyecto a GitHub
1. Crea un repositorio nuevo en [github.com](https://github.com) (puedes crear repositorios públicos o privados ilimitados en la cuenta gratuita).
2. Sube todos los archivos de esta carpeta `querencia/` al repositorio (`main`).

### Paso 2: Publicar en Render
1. Entra a [render.com](https://render.com) e inicia sesión con tu cuenta de **GitHub**.
2. Haz clic en **New + → Web Service** y selecciona tu repositorio `querencia`.
3. Render detectará `render.yaml` automáticamente (o verifica estos datos):
   - **Runtime:** `Node`
   - **Build Command:** *(dejar vacío)*
   - **Start Command:** `node server.js`
   - **Instance Type:** `Free`
4. Haz clic en **Create Web Service**.
5. Al abrir tu enlace `https://tu-app.onrender.com`:
   - Se mostrará únicamente el nombre **Querencia** y el botón **Descargar el juego**.
   - Al instalar/abrir el juego, funcionará automáticamente en **1 celular** y en **2 celulares a distancia** desde el mismo servidor.

> **Nota sobre el plan gratuito de Render:** Si nadie entra durante 15 minutos, el servidor entra en reposo y tarda entre 30 y 50 segundos en despertar en la primera visita; la aplicación ya está configurada para esperar ese tiempo automáticamente.
