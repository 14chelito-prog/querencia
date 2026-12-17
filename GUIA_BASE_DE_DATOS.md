# Guía: activar la base de datos (cuentas en cualquier dispositivo)

Sin base de datos, cada cuenta de Querencia vive solo en el celular donde se creó. Con esta guía, las cuentas y el progreso (nivel, racha, citas cumplidas, nombres) se guardan en la nube: inician sesión en cualquier celular o computadora y encuentran todo igual.

Usaremos **Supabase**, que es gratis para este uso. Tiempo estimado: 10 minutos. No hay que programar: solo copiar y pegar.

> Primero publica la página siguiendo `GUIA_GITHUB_VERCEL.md`. Después vuelve aquí.

---

## 1. Crear la cuenta y el proyecto en Supabase

1. Entra a <https://supabase.com> y toca **Start your project**. Puedes registrarte con tu cuenta de GitHub.
2. Toca **New project**.
3. Completa:
   - **Name:** `querencia`
   - **Database Password:** toca **Generate a password** y guárdala en un lugar seguro. Querencia no la usa, pero Supabase la pide.
   - **Region:** la más cercana a ustedes (por ejemplo, *South America (São Paulo)*).
4. Toca **Create new project** y espera 1 o 2 minutos a que termine de prepararse.

## 2. Crear las tablas (copiar y pegar)

1. En el menú de la izquierda, entra a **SQL Editor**.
2. Toca **New query** (o el botón **+**).
3. Abre el archivo `supabase/schema.sql` del proyecto, copia **todo** su contenido y pégalo en el editor.
4. Toca **Run** (o Ctrl + Enter).
5. Debe aparecer **Success. No rows returned**. Si sale una advertencia sobre "operaciones destructivas", confirma: el script no borra datos.

Esto crea las cuentas (con la contraseña cifrada), el progreso de cada pareja y la protección contra intentos repetidos. Puedes ejecutarlo otra vez cuando quieras: no borra nada.

## 3. Copiar los dos datos de conexión

1. En el menú de la izquierda, toca el engranaje **Project Settings**.
2. Entra a **API Keys** y copia la clave **Publishable key**, que empieza con `sb_publishable_`.
   - Si tu proyecto muestra la pestaña **Legacy API keys**, también sirve la clave **anon public**.
   - **Nunca** uses la clave **secret** ni la **service_role**: esas no se ponen en una página web.
3. Entra a **Data API** (o, según la versión, a **API**) y copia la **Project URL**, del tipo `https://abcdefghijkl.supabase.co`.

> La clave publishable está hecha para estar en la página: con ella solo se pueden usar las funciones de Querencia, no leer las tablas.

## 4. Pegarlos en la página

1. En GitHub, abre tu repositorio y entra a `js/config.js`.
2. Toca el ícono del **lápiz** (Edit this file).
3. Al final del archivo, llena las dos líneas:

```js
window.QUERENCIA_SUPABASE_URL = 'https://abcdefghijkl.supabase.co';
window.QUERENCIA_SUPABASE_KEY = 'sb_publishable_xxxxxxxxxxxxxxxxxxxx';
```

4. Toca **Commit changes** y luego **Commit changes** otra vez.
5. Vercel publica la nueva versión solo, en unos segundos.

## 5. Probar

1. Abre su página de Vercel y recárgala dos veces.
2. En la pantalla de inicio debe decir: *"Su cuenta se guarda en la nube: pueden entrar desde cualquier celular o computadora."*
3. Toca **Crear cuenta**, elige un usuario y una contraseña y entra.
4. En otro celular, abre la página e inicia sesión con el mismo usuario: verán el mismo nivel y las mismas citas.

Si ya habían jugado en ese celular antes de activar la base de datos, al crear la cuenta su progreso se sube automáticamente.

## 6. Mantener la base de datos despierta

El plan gratuito de Supabase **pausa el proyecto si pasa 7 días sin uso**. Mientras está pausado no se puede iniciar sesión (el modo **Entrar sin cuenta** sigue funcionando).

El proyecto incluye una tarea automática de GitHub (`.github/workflows/mantener-supabase.yml`) que hace una consulta pequeña cada 3 días para mantenerla activa. Lee los datos de `js/config.js`, así que no hay que configurar nada más.

- Comprueba que la carpeta `.github` se subió al repositorio. Al arrastrar archivos desde la computadora, a veces las carpetas que empiezan con punto quedan ocultas. Si no está, en GitHub toca **Add file**, luego **Create new file**, escribe como nombre `.github/workflows/mantener-supabase.yml` y pega el contenido del archivo. Haz lo mismo con `.github/workflows/ping-supabase.sh`.
- Para probarla: pestaña **Actions** del repositorio, luego **Mantener Supabase activo** y **Run workflow**. Debe terminar en verde con el mensaje *"Base de datos activa"*.
- GitHub apaga las tareas programadas si el repositorio pasa 60 días sin cambios. Si eso ocurre, verás un aviso en **Actions** con un botón para volver a activarla.

Si aun así se pausa, entra a <https://supabase.com/dashboard>, abre el proyecto y toca **Restore project**. No se pierde nada.

## Preguntas frecuentes

| Pregunta | Respuesta |
|---|---|
| ¿Dónde veo las cuentas creadas? | En Supabase, en **Table Editor**, tabla `q_users`. Las contraseñas aparecen cifradas (empiezan con `$2a$`), nadie puede leerlas. |
| Olvidamos la contraseña | Como no se usa correo, no hay recuperación automática. Tú puedes borrar la cuenta en **Table Editor**, tabla `q_users` (fila, luego **Delete**), y la pareja crea otra. |
| ¿Cómo cierro todas las sesiones de una cuenta? | En **Table Editor**, tabla `q_sessions`, borra las filas de ese usuario. La próxima vez que abran la app, les pedirá iniciar sesión. |
| Después de 5 contraseñas incorrectas no deja entrar | Es la protección contra intentos: esperen 1 minuto. |
| ¿Qué pasa si no hay internet? | Pueden seguir jugando: el progreso se guarda en el celular y se sube solo cuando vuelve la conexión. |
| ¿Cuánto cuesta? | El plan gratuito de Supabase alcanza de sobra para miles de parejas. |
| ¿Puedo volver a como estaba? | Sí: deja vacías las dos líneas de `js/config.js` y las cuentas vuelven a guardarse solo en cada dispositivo. |
