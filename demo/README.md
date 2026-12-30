# Datos de demostración

Tres documentos de una empresa ficticia, la Cooperativa Río Manso, para probar la aplicación sin usar información real.

Con la aplicación encendida, y con Node 20 o superior:

```bash
node demo/cargar.mjs
```

Los carga en la cuenta de `standard_user`. Para usar otra: `node demo/cargar.mjs usuario contraseña`. Si se corre de nuevo no los repite. Procesarlos usa un poco de cuota de Gemini. Para quitarlos, se borran desde Documentos: tienen la etiqueta `demo`.

Funciona solo en desarrollo, porque en producción Keycloak no permite ingresar desde un script.

## Preguntas para probar

| Pregunta | Qué muestra |
| :--- | :--- |
| ¿Cuántos días de vacaciones me corresponden con siete años de antigüedad? | Respuesta con fuente: 21 días corridos |
| ¿Y con cuánta anticipación tengo que pedirlas? | Repregunta que depende de la anterior: 30 días |
| ¿Puedo trabajar desde casa en mi segundo mes? | Un dato que está en una tabla: no, recién después de los primeros 3 meses |
| ¿Cuánto cobra el gerente general? | No está en los documentos, y lo dice |
| Compará lo que dicen la guía de ingreso y el manual de seguridad sobre trabajo remoto | En modo agente: combina dos documentos |
