# Guía: conectar la base de datos (obligatoria)

Querencia guarda en la base de datos las cuentas (usuario y PIN), los códigos para canjear, las compras, los ajustes del panel de administración **y el contenido de los juegos**. Así, solo las cuentas con acceso vigente reciben las cartas y preguntas, y el nivel +18 solo llega a quienes tienen acceso total.

**Sin la base de datos la página muestra "Falta conectar la base de datos" y nadie puede entrar.**

Usaremos **Supabase**, que es gratis para este uso. Tiempo estimado: 10 minutos. No hay que programar: solo copiar y pegar.

---

## 1. Crear la cuenta y el proyecto en Supabase

1. Entra a <https://supabase.com> y toca **Start your project**. Puedes registrarte con tu cuenta de GitHub.
2. Toca **New project**.
3. Completa:
   - **Name:** `querencia`
   - **Database Password:** toca **Generate a password** y guárdala en un lugar seguro. Querencia no la usa, pero Supabase la pide.
   - **Region:** la más cercana a ustedes (por ejemplo, *South America (São Paulo)*).
4. Toca **Create new project** y espera 1 o 2 minutos a que termine de prepararse.

## 2. Instalar Querencia en la base de datos (copiar y pegar)

1. En el menú de la izquierda, entra a **SQL Editor**.
2. Toca **New query** (o el botón **+**).
3. Abre el archivo **`supabase/instalar.sql`** del repositorio, copia **todo** su contenido y pégalo en el editor.
   - En GitHub: abre el archivo, toca el botón **Copy raw file** (dos cuadraditos) arriba a la derecha.
4. Toca **Run** (o Ctrl + Enter).
5. Debe aparecer **Success. No rows returned**. Si sale una advertencia sobre "operaciones destructivas", confirma: el script no borra cuentas, códigos ni pedidos.

Esto crea:

- Las cuentas **zeus** (superadministrador) y **eris** (usuaria con acceso total sin vencimiento), las dos con PIN **1234**.
- Las tablas de códigos, compras, ajustes y registro de actividad, protegidas: con la clave pública nadie puede leerlas, solo usar las funciones de Querencia.
- El contenido de los juegos.

Puedes ejecutarlo otra vez cuando quieras (por ejemplo, cuando el proyecto traiga cartas nuevas): no borra nada y no cambia los PIN.

> Usa siempre `supabase/instalar.sql`. El archivo `supabase/esquema.sql` es solo una parte (sin el contenido de los juegos). Si ves un archivo antiguo `supabase/schema.sql`, ya no se usa.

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
5. Vercel publica la nueva versión sola, en unos segundos.

## 5. Primer ingreso (importante)

1. Abre su página de Vercel y recárgala dos veces.
2. Entra con usuario **zeus** y PIN **1234**.
3. La página les pedirá cambiar el PIN: elijan uno de **6 a 8 números** que nadie conozca.
4. Toquen **Admin** (arriba) para abrir el panel de administración. Sigan `GUIA_ADMIN.md`.
5. Entren también con **eris** / **1234** y cambien su PIN.

Mientras zeus y eris usen el PIN 1234, cualquiera que lea este repositorio podría entrar.

## 6. Mantener la base de datos despierta

El plan gratuito de Supabase **pausa el proyecto si pasa 7 días sin uso**. Mientras está pausado nadie puede entrar a la página.

El proyecto incluye una tarea automática de GitHub (`.github/workflows/mantener-supabase.yml`) que hace una consulta pequeña cada 3 días para mantenerla activa. Lee los datos de `js/config.js`, así que no hay que configurar nada más.

- Para probarla: pestaña **Actions** del repositorio, luego **Mantener Supabase activo** y **Run workflow**. Debe terminar en verde con el mensaje *"Base de datos activa"*.
- GitHub apaga las tareas programadas si el repositorio pasa 60 días sin cambios. Si eso ocurre, verás un aviso en **Actions** con un botón para volver a activarla.

Si aun así se pausa, entra a <https://supabase.com/dashboard>, abre el proyecto y toca **Restore project**. No se pierde nada.

## Actualizar: salas para jugar en dos celulares

Si ya habías instalado Querencia antes, solo falta agregar las salas:

1. En GitHub abre `supabase/salas.sql` y toca el botón **Copy raw file** (dos cuadritos, arriba a la derecha del archivo).
2. En Supabase entra a **SQL Editor**, toca **New query**, pega y presiona **Run**.
3. Abajo debe aparecer **Salas instaladas correctamente**.

No borra usuarios, códigos, compras ni contenido, y se puede ejecutar más de una vez.

## Preguntas frecuentes

| Pregunta | Respuesta |
|---|---|
| ¿Dónde veo las cuentas? | En la página: **Admin**, pestaña **Usuarios**. También en Supabase, **Table Editor**, tabla `q_users` (los PIN aparecen cifrados, empiezan con `$2a$`). |
| Alguien olvidó su PIN | En **Admin**, **Usuarios**, **Editar**, **Restablecer PIN**. |
| Olvidé el PIN de zeus | En Supabase, **SQL Editor**, ejecuten: `update public.q_users set pass_hash = extensions.crypt('482915', extensions.gen_salt('bf', 10)), fails = 0, lock_until = null where username = 'zeus';` (cambien `482915` por el PIN nuevo). |
| Después de varios PIN incorrectos no deja entrar | Es la protección contra intentos: cada 5 fallos la cuenta se bloquea 1 minuto, luego 5, 15, 60 minutos y 6 horas. Un administrador puede desbloquearla en **Usuarios**. |
| ¿Qué pasa si no hay internet? | Si ya entraron antes en ese celular, pueden seguir jugando con la copia guardada; el progreso se sube cuando vuelve la conexión. |
| ¿Cuánto cuesta? | El plan gratuito de Supabase alcanza de sobra para miles de parejas. |
| Agregué o cambié cartas en `js/base.js` o `js/extra.js` | Ejecuten `node herramientas/generar-sql.mjs` para regenerar `supabase/instalar.sql` y vuelvan a pegarlo en el **SQL Editor**. |
