# Guía del panel de administración

Entren a la página con **zeus** y toquen **Admin** en la barra de arriba (en el celular: el ícono de la persona, luego **Panel de administración**).

| Cuenta | Qué es | Qué puede hacer |
|---|---|---|
| **zeus** | Superadministrador | Todo: usuarios, códigos, compras, ajustes, crear otros administradores. |
| Administradores que zeus cree | Administrador | Usuarios normales, códigos y compras. No cambia ajustes ni otras cuentas de administración. |
| **eris** | Usuaria normal con acceso total sin vencimiento | Juega todo, incluido el nivel +18. No ve el panel. |
| Cuentas creadas con un código | Usuario normal | Juega según su plan y hasta su fecha de vencimiento. |

Las sesiones de administración duran **12 horas**; las de usuario, 30 días.

---

## 1. Cómo se entra a la página

- **Iniciar sesión:** usuario y PIN (4 a 8 números; para administradores, 6 a 8).
- **Tengo un código:** la persona escribe el código, elige su usuario y su PIN, y la cuenta queda creada con el plan del código.
- **Comprar acceso:** elige un plan, paga por QR o con tarjeta, envía el comprobante y recibe un número de pedido y una clave. Cuando ustedes aprueban el pago, el código aparece en **Consultar mi pedido**.
- Si el acceso de alguien vence, al entrar verá **Su acceso terminó** con opciones para canjear otro código o comprar.

No hay otra forma de crear cuentas: o con un código, o creadas por ustedes en el panel.

## 2. Planes

| Plan | Incluye |
|---|---|
| **Acceso total** | Todos los juegos y los tres niveles (suave, medio y +18). |
| **Básico** | Todos los juegos en niveles suave y medio. El contenido +18 ni siquiera se descarga en su celular. |

Cada código o plan tiene una duración en días, o **de por vida** si se deja vacía. Si alguien canjea un código cuando todavía tiene acceso, los días se **suman** a lo que le queda, y si el código es de acceso total, su cuenta sube a acceso total.

## 3. Códigos

Pestaña **Códigos**:

1. Elijan cantidad (hasta 200 por vez), plan, días de acceso, usos por código (normalmente 1) y, si quieren, en cuántos días vence el código si nadie lo canjea.
2. Toquen **Generar** y luego **Copiar**. Envíen el código por WhatsApp o como prefieran.
3. Los códigos tienen el formato `QRN-XXXX-XXXX-XXXX` y no usan letras que se confunden (I, L, O, 0, 1).
4. **Anular** deja un código sin efecto. Quien ya lo canjeó conserva su acceso.

## 4. Compras

### Configurar los pagos (pestaña **Ajustes**, solo zeus)

- **Planes y precios:** nombre, precio, tipo de acceso, días (vacío = de por vida) y una descripción corta. La moneda por defecto es `Bs`.
- **Pago con QR:** suban la imagen del QR de cobro de su banco o billetera (una captura del QR sirve). Escriban instrucciones si quieren.
- **Pago con tarjeta de banco:** peguen el **enlace de pago** que les da su banco o pasarela (empieza con `https://`). El comprador paga ahí con una tarjeta de débito o crédito **habilitada para compras por internet** y vuelve con el número de operación.
- **WhatsApp:** su número con código de país (por ejemplo `59171234567`). Aparece un botón para que el comprador les avise.
- **Ventas abiertas** y **Permitir crear cuentas con código:** apáguenlos si quieren pausar.

> Querencia nunca ve ni guarda datos de tarjetas. El cobro lo hace su banco o pasarela en su propia página segura. Para cobrar con tarjeta necesitan un enlace de pago de su banco o de un servicio de cobros (por ejemplo, el "link de pago" o "botón de pago" que ofrecen muchos bancos y pasarelas). Ese servicio pide sus propios datos de comercio; no se puede crear desde aquí.

### Revisar y aprobar (pestaña **Compras**)

1. Cada pedido muestra el plan, el monto, el método, el nombre, el contacto, el número de operación y la foto del comprobante (**Ver comprobante**).
2. Revisen en la app de su banco que el dinero **realmente llegó**. Los comprobantes se pueden falsificar: no aprueben solo por la foto.
3. Toquen **Aprobar y generar código**. El código queda unido al pedido: el comprador lo ve al consultar su pedido, y ustedes pueden enviárselo con el botón **Enviar por WhatsApp**.
4. Si no encuentran el pago, toquen **Rechazar** y escriban el motivo: el comprador lo verá.

El número que aparece en la pestaña **Compras** indica cuántos pedidos esperan revisión.

## 5. Usuarios

Pestaña **Usuarios** → **Editar**:

- Cambiar plan, dar acceso por X días, hasta una fecha o sin vencimiento.
- Desactivar la cuenta (no podrá entrar y se cierran sus sesiones).
- **Restablecer PIN** si lo olvidó (se cierran sus sesiones).
- **Desbloquear** si se bloqueó por intentos fallidos.
- **Cerrar sus sesiones** en todos los dispositivos.
- **Eliminar** (borra la cuenta y su progreso; hay que escribir el nombre para confirmar).
- zeus puede convertir a un usuario en **Administrador** o crearlo así con **Nuevo usuario**.

## 6. Ajustes de la página

Además de los pagos, en **Ajustes** pueden escribir un **anuncio** que todos verán al entrar (por ejemplo, una promoción). Déjenlo vacío para quitarlo.

## 7. Actividad

La pestaña **Actividad** muestra los últimos 300 eventos: ingresos, bloqueos por intentos fallidos, canjes, compras y cada acción de administración, con la IP. Las filas amarillas son intentos fallidos o bloqueos.

---

## Seguridad: lo que ya hace la página

- **PIN cifrado** con bcrypt; las sesiones se guardan como huella (hash), no en texto.
- **Bloqueo progresivo** por cuenta: cada 5 PIN incorrectos, 1 minuto, 5, 15, 60 minutos y 6 horas. Además, un límite de intentos por conexión (IP) para inicio de sesión, canjes, compras y consultas.
- **El contenido de los juegos ya no está en la página pública:** solo lo entrega la base de datos a cuentas con acceso vigente, y el +18 solo a acceso total.
- **Todas las tablas cerradas** a la clave pública; cada acción del panel vuelve a comprobar en la base de datos que quien la pide es administrador.
- **Encabezados de seguridad** en Vercel (`vercel.json`): política de contenido (CSP) que solo permite scripts de la propia página, prohibición de mostrarse dentro de otras páginas (contra engaños tipo clickjacking), HTTPS obligatorio y sin acceso a cámara, micrófono ni ubicación.
- **Registro de actividad** de todo lo importante.

## Seguridad: lo que deben hacer ustedes

1. **Cambiar los PIN iniciales** de zeus y eris (1234) el primer día. zeus necesita un PIN de 6 a 8 números.
2. **Hacer privado el repositorio de GitHub.** Hoy es público: cualquiera puede leer el código (no las cuentas ni las compras, que están en Supabase). En GitHub: **Settings** → **General** → al final, **Danger Zone** → **Change repository visibility** → **Make private**. Vercel sigue publicando igual.
3. No compartan la contraseña de Supabase ni la clave **secret** / **service_role**.
4. Aprueben compras solo cuando vean el dinero en su banco.
5. Si sospechan que alguien conoce un PIN de administración, cámbienlo: se cierran las demás sesiones.
