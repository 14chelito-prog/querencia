// Configuración opcional de descargas.
// Si subes un APK a la carpeta downloads/ con el nombre querencia.apk, el botón "Android" lo descargará directamente.
// Si el APK está en otro lugar (por ejemplo, en un Release de GitHub), pon aquí su enlace.
window.QUERENCIA_APK = 'downloads/querencia.apk';
// Si algún día publicas la app en la App Store, pon aquí el enlace:
window.QUERENCIA_APPSTORE = '';

// ---------------------------------------------------------------------------
// Base de datos (OBLIGATORIA): cuentas, códigos, compras, panel de administración y el contenido de los juegos.
// Sigue GUIA_BASE_DE_DATOS.md y pega aquí los dos datos de tu proyecto de Supabase (Project Settings, luego API).
// IMPORTANTE: usa solo la clave pública ("publishable" sb_publishable_... o "anon public").
// NUNCA pongas aquí la clave secreta ("secret" o "service_role"): esta página la puede ver cualquiera.
window.QUERENCIA_SUPABASE_URL = 'https://zanyduryhhwubcuumtup.supabase.co';   // Ejemplo: 'https://abcdefghijkl.supabase.co'
window.QUERENCIA_SUPABASE_KEY = 'sb_publishable_Mhk_87UxcAa4ujQloSsXKw_cKz6MpXl';   // La clave "publishable" (sb_publishable_...) o la "anon public"
