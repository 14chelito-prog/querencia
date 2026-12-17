// =====================================================================
//  QUERENCIA v2 · Contenido nuevo
//  {a} = jugador que responde/actúa · {b} = su pareja · {p} = pareja (cartas)
// =====================================================================

// --------------------------------------------------------------- Frases divertidas en los tests simultáneos
export const QUIPS = {
  // uno ya respondió, el otro todavía no
  wait: [
    '{a} ya eligió sin dudar… {b}, ¿lo estás pensando demasiado?',
    '{a} respondió en tiempo récord. Presión total para {b}.',
    '{b}, piensa bien: {a} ya dejó su respuesta guardada.',
    'El reloj corre, {b}. {a} está mirando el techo de lo tranquilo/a que está.',
    '{a} ya votó. {b}, ¿vas a seguir tu corazón o tu instinto?',
    'Dicen que la primera respuesta es la correcta, {b}. {a} ya la dio.',
  ],
  // eligieron distinto
  diff: [
    '¿Cómo vas a elegir eso, {a}, si {b} no piensa lo mismo?',
    'Houston, tenemos un problema: {a} y {b} no se pusieron de acuerdo.',
    '{a} dice una cosa, {b} dice otra. Esta noche hay tema de conversación.',
    'Polos opuestos… pero dicen que se atraen.',
    'Alguien no estaba prestando atención en las citas. ¿Verdad, {a}?',
    '{b}, ¿estás seguro/a de que conoces a {a}?',
    'Esta respuesta va directo al buzón de “lo hablamos después”.',
    'Nadie gana discutiendo… pero esto merece una explicación.',
  ],
  // eligieron lo mismo
  same: [
    'Telepatía nivel experto.',
    'Mismo cerebro, dos cuerpos.',
    '{a} y {b}: sincronizados como el wifi de casa.',
    '¡Coincidencia total! Alguien choque esos cinco.',
    'Esto ya parece ensayado.',
    'Si siguen así, van a terminar hablando al mismo tiempo.',
    'Respuesta idéntica. El amor también es estadística.',
  ],
  // rachas
  streakSame: ['Van {n} coincidencias seguidas. ¿Se pasaron las respuestas por debajo de la mesa?', '{n} seguidas iguales. Sospechoso… y adorable.'],
  streakDiff: ['{n} diferencias seguidas. Esto se está poniendo interesante.', '{n} seguidas sin coincidir. Respiren hondo y sigan.'],
  // adivinar (¿Qué tanto me conoces?)
  guessOk: ['{b} te conoce mejor que tu propio celular, {a}.', '¡Bingo! {b} sí prestaba atención.', 'Acierto limpio. {b} suma puntos de pareja.'],
  guessBad: ['{b}, ¿con quién has estado viviendo todo este tiempo?', 'Fallo. {a} espera una explicación… y un beso de disculpa.', '{b} necesita repasar la materia “{a}” urgentemente.'],
};

// --------------------------------------------------------------- Mini-retos (muro)
export const MINI = [
  'Mándale un audio de 10 segundos diciendo por qué te gusta.',
  'Cocinen algo juntos sin usar receta.',
  'Hagan una foto recreando su primera foto juntos.',
  'Den un paseo de 20 minutos sin celular.',
  'Escribe tres cosas que admiras de tu pareja en un papel y escóndelo.',
  'Bailen una canción completa en la cocina.',
  'Desayunen juntos antes de las 9 este fin de semana.',
  'Hagan una lista de 5 lugares a los que quieren ir.',
  'Abrazo de 20 segundos al llegar a casa. Hoy y mañana.',
  'Elijan una serie nueva y vean solo el primer capítulo.',
  'Cambien de lado de la cama por una noche.',
  'Prepárale su bebida favorita sin que lo pida.',
  'Hagan una playlist compartida con 10 canciones cada uno.',
  'Envía un mensaje de amor a media mañana, sin motivo.',
  'Lean en voz alta un capítulo de un libro, por turnos.',
  'Planten una semilla y pónganle nombre.',
  'Cuéntense un miedo que nunca han dicho en voz alta.',
  'Hagan una cena con lo que quede en la nevera.',
  'Paseo nocturno para mirar las luces de la ciudad.',
  'Masaje de manos de 3 minutos para cada uno.',
  'Tómense una foto en blanco y negro, muy de película.',
  'Hagan un “día del sí”: proponer y aceptar sin discutir.',
  'Escribe una nota y pégala en el espejo del baño.',
  'Retense a 10 flexiones o sentadillas: el que pierde lava los platos.',
  'Inventen un saludo secreto solo de ustedes.',
  'Vean el atardecer juntos aunque sea desde la ventana.',
  'Elijan un postre que nunca hayan probado y compártanlo.',
  'Hagan una videollamada aunque estén en la misma casa (solo por risas).',
  'Organicen un rincón de la casa juntos en 15 minutos.',
  'Cuéntense el mejor momento de su semana.',
  'Hoy, cada beso tiene que durar al menos 5 segundos.',
  'Duerman abrazados toda la noche (o lo que aguanten).',
  'Prepárense un baño o ducha caliente con velas.',
  'Elijan la ropa del otro para mañana.',
  'Hagan un brindis por algo pequeño que salió bien hoy.',
  'Escuchen la canción de su primera cita con los ojos cerrados.',
];

// --------------------------------------------------------------- Charla (muro)
export const CHARLA = [
  '¿Qué es algo que te hizo sonreír esta semana y no me contaste?',
  'Si pudiéramos mudarnos a cualquier ciudad por un año, ¿cuál sería?',
  '¿Qué tradición de tu familia te gustaría que tuviéramos?',
  '¿Cuál es el mejor consejo de pareja que has escuchado?',
  '¿Qué canción pondrías en la película de nuestra vida?',
  '¿Qué cosa nueva te gustaría aprender este año?',
  '¿Qué te gustaría que hiciéramos más seguido?',
  '¿En qué momento te sentiste más orgulloso/a de nosotros?',
  '¿Cómo sería tu domingo perfecto conmigo?',
  '¿Qué hábito mío te parece más tierno?',
  '¿Qué te hace sentir en casa?',
  '¿Qué sueño tenías de niño/a que todavía te gustaría cumplir?',
  '¿Cuál es tu recuerdo favorito de nuestras primeras citas?',
  '¿Qué tres palabras nos describen como pareja?',
  'Si tuviéramos un día libre mañana, ¿qué haríamos?',
  '¿Qué es lo más valiente que has hecho por amor?',
  '¿Qué te gustaría que supiera sobre cómo te sientes últimamente?',
  '¿Qué lugar te recuerda a mí?',
  '¿Cuál ha sido nuestro mayor aprendizaje juntos?',
  'Si escribieras una carta para nosotros en diez años, ¿qué dirías?',
  '¿Qué cosa pequeña puedo hacer mañana para alegrarte el día?',
  '¿Qué es lo más divertido que nos ha pasado juntos?',
  '¿Qué opinas que hacemos muy bien como equipo?',
  '¿Qué meta te gustaría que cumpliéramos este año?',
  '¿Qué te gustaría celebrar que nunca celebramos?',
  '¿Qué película te hizo creer en el amor?',
  '¿Qué es lo primero que notaste de mí?',
  '¿Qué te da paz cuando estás estresado/a?',
  '¿Qué viaje haríamos si el dinero no importara?',
  '¿Qué recuerdo de tu infancia te gustaría revivir conmigo?',
];

// --------------------------------------------------------------- Reto del día (uno por día, igual para toda la pareja)
export const DAILY = {
  s: [
    'Hoy, díganse “gracias” por algo concreto antes de dormir.',
    'Envíense una foto de algo que les recuerde al otro.',
    'Cocinen juntos la cena, aunque sea algo sencillo.',
    'Cinco minutos de abrazo sin hablar, sin celular.',
    'Escriban en un papel tres recuerdos felices juntos y compárenlos.',
    'Elijan una canción del día y bailen al menos una vez.',
    'Hagan un cumplido sincero cada uno, mirándose a los ojos.',
    'Caminen juntos al menos 15 minutos.',
    'Pregúntense: ¿qué necesitas de mí esta semana?',
    'Preparen el desayuno del otro mañana. Hoy compren lo que falte.',
    'Vean fotos de su primer año juntos.',
    'Cuéntense un chiste malo cada uno. Prohibido no reírse.',
    'Hagan una lista de 10 cosas que les gustan del otro.',
    'Planeen la próxima cita con fecha y hora.',
    'Apaguen las pantallas una hora antes de dormir.',
  ],
  m: [
    'Besos en el cuello cada vez que se crucen en casa.',
    'Mensajes coquetos durante el día: al menos tres cada uno.',
    'Masaje de espalda de 5 minutos para cada uno.',
    'Elijan la ropa interior del otro para mañana.',
    'Una ducha juntos, sin prisa.',
    'Bailen pegados una canción lenta con las luces bajas.',
    'Duerman sin pijama esta noche.',
    'Susúrrense al oído lo que más les gusta del otro.',
    'Una cita en casa con vestimenta elegante.',
    'Besos de 10 segundos al saludarse y al despedirse.',
  ],
  x: [
    'Esta noche manda uno y el otro obedece. Mañana se invierten los roles.',
    'Venda en los ojos durante el juego previo.',
    'Estrenen un lugar de la casa que nunca hayan usado.',
    'Mensajes subidos de tono durante el día. La noche los cumple.',
    'Masaje con aceite de cuerpo completo, sin límite de tiempo.',
    'Cada uno elige una fantasía pequeña y la cumplen hoy.',
    'Striptease por turnos con una canción elegida por el otro.',
    'Hielo y velas: alternen frío y calor.',
    'Prohibido usar las manos durante los primeros 10 minutos.',
    'Una mañana entera en la cama, sin alarmas.',
  ],
};

// --------------------------------------------------------------- Guía nocturna (editorial)
export const TIPS = [
  { t: 'La regla de los veinte minutos', b: 'Antes de cualquier plan, regálense veinte minutos de conversación sin pantallas. Pregunten algo que no sea “¿cómo te fue?”: pregunten qué fue lo mejor del día y por qué.' },
  { t: 'La luz lo cambia todo', b: 'Apaguen la luz del techo. Una lámpara baja, velas o luces cálidas convierten la sala más común en un lugar íntimo. El cerebro asocia la luz cálida con descanso y cercanía.' },
  { t: 'Cocinar es jugar', b: 'Elijan una receta que ninguno haya hecho. Repártanse tareas, prueben, equivóquense. Lo importante no es el plato: es reírse del resultado juntos.' },
  { t: 'El juego antes del juego', b: 'Empiecen la noche con un juego suave y suban de nivel solo si los dos quieren. Las mejores noches se construyen poco a poco, nunca con prisa.' },
  { t: 'La pregunta del año', b: 'Una vez al mes, pregúntense: “¿Qué quieres que recordemos de este año?”. Anoten la respuesta. A fin de año, léanlas juntos.' },
  { t: 'Escuchar sin arreglar', b: 'Cuando tu pareja cuente algo difícil, pregunta primero: “¿Quieres que te escuche o que te ayude a resolverlo?”. Esa pregunta evita la mitad de las discusiones.' },
  { t: 'La música marca el ritmo', b: 'Armen una lista de canciones para la noche en tres partes: algo alegre para cenar, algo suave para conversar y algo lento para el final.' },
  { t: 'Rituales pequeños, efectos grandes', b: 'Un beso al salir, un mensaje a media tarde, un abrazo al llegar. Los rituales diarios pesan más que un gran gesto una vez al año.' },
  { t: 'Sorprender sin gastar', b: 'Una nota en el espejo, la cama hecha, el café servido. La sorpresa no se mide en dinero, se mide en atención.' },
  { t: 'Cerrar el día en paz', b: 'No se vayan a dormir enojados si pueden evitarlo. Si no hay solución esa noche, acuerden hablarlo mañana y dense un abrazo de todos modos.' },
];
export const RITUAL = [
  ['Luz', 'Velas o una lámpara cálida. Nada de luz blanca.'],
  ['Música', 'Una lista suave a volumen bajo, que acompañe sin interrumpir.'],
  ['Aroma', 'Una vela perfumada, incienso o simplemente sábanas limpias.'],
  ['Pantallas', 'Celulares en otra habitación o boca abajo, en silencio.'],
  ['Algo rico', 'Una copa, un té o un postre para compartir.'],
  ['Un juego', 'Empiecen en nivel suave. Suban solo si los dos quieren.'],
];
export const PULL_QUOTES = [
  'Amar no es mirarse el uno al otro; es mirar juntos en la misma dirección.',
  'Las parejas que juegan juntas se ríen juntas, y las que se ríen juntas se quedan.',
  'El romance no está en los grandes gestos: está en la atención de todos los días.',
];

// --------------------------------------------------------------- Juego: Dos verdades y una mentira
export const TWO_TRUTHS = [
  'tu infancia', 'tus primeros trabajos', 'tus viajes', 'tus amistades del colegio', 'cosas que te dan miedo',
  'comidas que odias o amas', 'tu primera cita con alguien', 'cosas que hiciste por amor', 'tus talentos ocultos',
  'momentos vergonzosos', 'tu familia', 'deportes o hobbies', 'cosas que te hacen llorar', 'secretos de adolescencia',
  'tu primer celular o computadora', 'sueños que tuviste', 'cosas que rompiste sin querer', 'lugares donde viviste',
  'premios o logros', 'manías que nadie conoce',
];

// --------------------------------------------------------------- Juego: Completa la frase
export const COMPLETE = {
  s: [
    'Me enamoré de ti cuando…', 'Lo que más me hace reír de ti es…', 'Nuestro mejor viaje fue…', 'Si fueras una comida serías…',
    'Lo primero que pensé de ti fue…', 'Me encanta cuando tú…', 'Nuestra canción debería ser…', 'Un día perfecto contigo sería…',
    'Algo que nunca te dije es…', 'Me siento orgulloso/a de ti porque…', 'Si fuéramos una película seríamos…', 'Tu superpoder secreto es…',
    'Cuando te veo dormir pienso…', 'Lo más tierno que has hecho fue…', 'Contigo aprendí que…',
  ],
  m: [
    'Lo que más me atrae de ti es…', 'Me pongo celoso/a cuando…', 'Me encantaría que me sorprendieras con…', 'La ropa que más me gusta que uses es…',
    'Un beso perfecto sería…', 'Me derrito cuando me dices…', 'Me gustaría que esta noche…', 'La primera vez que te besé sentí…',
    'Algo que me gustaría probar contigo es…', 'Mi lugar favorito de tu cuerpo es…',
  ],
  x: [
    'Lo que más me excita de ti es…', 'Mi fantasía contigo es…', 'Esta noche quiero que me…', 'El lugar más atrevido donde lo haría contigo es…',
    'Lo que más disfruto cuando estamos juntos en la cama es…', 'Me vuelve loco/a cuando tú…', 'Una cosa que nunca te pedí es…',
    'Si tuviera una hora a solas contigo ahora mismo…', 'Mi recuerdo más caliente contigo es…', 'Quiero que me susurres…',
  ],
};

// --------------------------------------------------------------- Preguntas extra para ¿Qué tanto me conoces?
export const KNOW_EXTRA = [
  { q: '¿Qué hago cuando estoy aburrido/a?', o: ['Veo videos', 'Como algo', 'Duermo', 'Escribo a alguien'] },
  { q: '¿Qué me da más vergüenza?', o: ['Hablar en público', 'Bailar', 'Cantar', 'Llorar delante de otros'] },
  { q: '¿Cuál sería mi trabajo soñado?', o: ['Artista', 'Viajero/a', 'Empresario/a', 'Ayudar a otros'] },
  { q: '¿Qué hago primero al llegar a casa?', o: ['Quitarme los zapatos', 'Comer algo', 'Tirarme en el sofá', 'Ducharme'] },
  { q: '¿Qué tipo de música escucho más?', o: ['Reguetón o urbano', 'Pop', 'Rock', 'Baladas'] },
  { q: '¿Cómo prefiero que me pidan perdón?', o: ['Con palabras', 'Con un abrazo', 'Con un detalle', 'Con hechos'] },
  { q: '¿Qué haría con un millón de dólares?', o: ['Viajar', 'Comprar una casa', 'Invertir', 'Regalar a mi familia'] },
  { q: '¿Qué me pone más nervioso/a?', o: ['Las entrevistas', 'Los aviones', 'Conocer gente', 'Llegar tarde'] },
  { q: '¿Qué prefiero para cenar un viernes?', o: ['Pizza', 'Hamburguesa', 'Sushi', 'Algo casero'] },
  { q: '¿Cuál es mi forma favorita de relajarme?', o: ['Un baño largo', 'Una serie', 'Salir a caminar', 'Dormir'] },
];

// --------------------------------------------------------------- Esto o aquello extra
export const THIS_THAT_EXTRA = [
  ['Netflix', 'Salir a bailar'], ['Desayuno', 'Cena'], ['Ciudad', 'Pueblo'], ['Lluvia de estrellas', 'Fuegos artificiales'],
  ['Escribir', 'Llamar'], ['Abrazo largo', 'Beso corto'], ['Planificar', 'Improvisar'], ['Mar', 'Piscina'],
  ['Helado', 'Chocolate caliente'], ['Mañana libre', 'Noche libre'],
];

// --------------------------------------------------------------- Sorpréndenos (mensajes para el resultado)
export const SURPRISE_INTRO = ['La suerte eligió por ustedes', 'Hoy toca esto', 'Plan sorpresa', 'El destino habló'];

// --------------------------------------------------------------- Rangos (sin emoticones)
export const RANKS = [[1, 'Chispa'], [3, 'Flechazo'], [5, 'Enamorados'], [8, 'Cómplices'], [12, 'Inseparables'], [16, 'Almas gemelas'], [20, 'Leyenda del amor']];
export const HEAT = {
  m: ['Un fin de semana sorpresa solo nosotros dos.', 'Bañarnos juntos con velas y música.', 'Una sesión de masajes por turnos.', 'Bailar pegados en la cocina.', 'Mandarnos mensajes coquetos todo el día.', 'Una cita a ciegas con venda en los ojos.', 'Besarnos bajo la lluvia.', 'Una noche de hotel en nuestra ciudad.', 'Dormir desnudos abrazados.', 'Una sesión de fotos sensual.', 'Ver una película romántica y no terminarla.', 'Darnos un baño de espuma con champaña.'],
  x: ['Usar una venda en los ojos.', 'Probar un juguete nuevo juntos.', 'Hacerlo en un lugar distinto de la casa.', 'Un juego de rol con disfraz.', 'Atar las manos suavemente.', 'Usar hielo y cera tibia.', 'Grabar audios atrevidos para el otro.', 'Hacerlo con un espejo cerca.', 'Una noche donde uno manda y el otro obedece.', 'Un striptease completo.', 'Usar comida en la intimidad.', 'Hacerlo al aire libre (con privacidad).', 'Una mañana entera en la cama.', 'Probar una posición nueva cada semana.'],
};
