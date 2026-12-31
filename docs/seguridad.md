# Seguridad

Qué protege la aplicación, cómo lo hace y qué falta. Las pruebas automáticas de permisos están en `backend/test/security.e2e-spec.ts`, y las de instrucciones escondidas, en `ai-service/evals/`.

## Quién puede hacer qué

| | Usuario | Administrador |
| :--- | :--- | :--- |
| Documentos propios | Todo | Todo |
| Documentos ajenos | Nada | Ver, editar, reprocesar y borrar. También entran en sus búsquedas y respuestas |
| Conversaciones propias | Todo | Todo |
| Conversaciones ajenas | Nada | Nada: solo ve cuántas hay |
| Usuarios y métricas | Nada | Ver |

Los roles se dan en Keycloak. Un cambio se nota con el siguiente token, como mucho a los 15 minutos.

## Identidad

- Keycloak guarda las contraseñas. La aplicación nunca las recibe.
- La interfaz usa Authorization Code con PKCE y tiene los tokens solo en memoria.
- El backend acepta únicamente tokens RS256 con firma, emisor, audiencia y vencimiento válidos. Todas las rutas piden sesión, salvo las marcadas como públicas.
- Una cuenta existente se vincula por email solo si Keycloak verificó ese email. Así nadie hereda la cuenta de otro registrándose con una dirección que dejó de usar.

## Archivos

- Se comprueban la extensión, el tipo declarado, el tamaño y los primeros bytes del contenido. La subida se corta al llegar al límite.
- Se guardan con un nombre aleatorio, y el original nunca forma parte de una ruta.
- El texto se extrae en el servicio de IA, que no tiene acceso a la base ni a los demás archivos.

## Inteligencia artificial

| Riesgo | Defensa |
| :--- | :--- |
| Un documento con órdenes escondidas | Las instrucciones viajan separadas de los datos. La pregunta y los fragmentos van en JSON, así que un texto no puede "cerrar" su bloque |
| Respuestas inventadas | Solo se responde con los fragmentos recuperados. Sin una cita real, la respuesta se descarta |
| Ver documentos ajenos a través de la IA | Los permisos se aplican antes de buscar. El modelo nunca recibe lo que la persona no puede leer |
| Un agente manipulado | Solo tiene herramientas de lectura, con un máximo de rondas. Sus argumentos se validan como si vinieran de un atacante |
| Gasto sin control | Límites por minuto y por día. Si no se puede contar, no se gasta |
| Filtrar la clave de Gemini | Solo la tiene el servicio de IA. No aparece en los logs |

Ninguna defensa contra instrucciones escondidas es perfecta. Por eso lo importante no depende del modelo: aunque lo engañen, no puede leer más de lo permitido ni modificar nada.

**El contenido de los documentos se envía a Google** para calcular embeddings, responder y resumir. En el plan gratuito, Google puede usarlo para mejorar sus productos y puede leerlo una persona, así que [sus condiciones](https://ai.google.dev/gemini-api/terms) piden no enviar información confidencial ni personal. En el plan pago no lo usa para eso.

## Red e infraestructura

- En desarrollo, los puertos solo se abren en la misma máquina.
- En producción, Caddy es la única entrada, con HTTPS y cabeceras de seguridad. Las bases no tienen puertos publicados ni salida a internet, y MongoDB pide clave.
- En producción, el backend no arranca con la clave interna de desarrollo y no publica la documentación de la API. No existen los usuarios de ejemplo, hay un mínimo de 10 caracteres para las contraseñas y Keycloak frena los intentos repetidos.
- Los errores internos responden un mensaje genérico, sin detalles.
- Los logs y las métricas no incluyen emails, nombres de archivo, preguntas ni contenidos.

## Claves

- Van en `.env` o `.env.production`, que Git ignora. El repositorio solo tiene plantillas y valores de desarrollo.
- Si se filtra la clave de Gemini, hay que revocarla en [Google AI Studio](https://aistudio.google.com/apikey), crear otra y reiniciar el servicio de IA.

## Lo que falta

- Mantener Keycloak al día: solo la última versión recibe correcciones de seguridad. [Cómo actualizarlo](../infrastructure/keycloak/README.md#actualizar-keycloak).
- Configurar el correo, para verificar direcciones y recuperar contraseñas.
- Pasar a Mongoose 9 antes de usar una dirección `mongodb+srv://`. `npm audit` informa dos avisos críticos en la versión actual, que no se aplican a esta configuración.
- Los archivos no pasan por un antivirus. La aplicación no los ejecuta ni permite descargarlos.
- Los archivos y la base no se cifran en disco: depende del servidor.
- No hay un registro de qué administrador vio o borró cada documento.
