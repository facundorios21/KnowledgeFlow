import { Link } from 'react-router';

import { Quiz, Term } from './ui';

export function Start() {
  return (
    <>
      <p className="lead">
        KnowledgeFlow responde preguntas sobre tus documentos. Subís archivos, preguntás con tus
        palabras y recibís una respuesta con el fragmento exacto que la respalda.
      </p>
      <h2>Los primeros cinco minutos</h2>
      <ol>
        <li>
          Desde <Link to="/">Inicio</Link>, que muestra cuántos documentos hay y en qué estado, entrá
          a <Link to="/documentos">Documentos</Link> y soltá un archivo PDF, DOCX o TXT.
        </li>
        <li>
          Esperá a que su estado pase de "Procesando" a "Listo". Suele tardar unos segundos, y más si
          el documento es largo.
        </li>
        <li>
          Abrí el <Link to="/chat">Chat</Link> y preguntá algo que esté en ese archivo.
        </li>
        <li>Tocá las fuentes, debajo de la respuesta, y compará lo que dice con el original.</li>
      </ol>
      <h2>Qué hace y qué no</h2>
      <p>
        No es un buscador de internet ni un chat de conocimiento general. Si le preguntás la capital
        de Francia y ningún documento tuyo lo dice, contesta que no tiene información suficiente. Es
        a propósito: vale más un "no sé" que una respuesta inventada.
      </p>
      <p>
        Tampoco modifica tus archivos ni actúa por vos. Lee, busca, resume y responde.
      </p>
      <h2>Cómo leer este manual</h2>
      <p>
        No hace falta saber programar. Las palabras técnicas aparecen subrayadas con puntos, como{' '}
        <Term id="token">token</Term>: tocalas y se explican ahí mismo. Todas están también en
        el <Link to="/manual/glosario">glosario</Link>.
      </p>
      <p>
        La primera parte alcanza para usar la aplicación. La segunda cuenta qué pasa por
        dentro, con piezas para tocar y probar. Nada de lo que hagas en ellas afecta a tus
        documentos.
      </p>
      <Quiz
        question="Preguntás algo que ningún documento tuyo menciona. ¿Qué responde?"
        correct={1}
        options={[
          ['Lo busca en internet', 'La aplicación nunca busca en internet. Solo usa tus documentos.'],
          ['Avisa que no tiene información suficiente', 'Prefiere reconocer que no sabe antes que inventar.'],
          ['Responde con lo que sabe el modelo', 'El modelo sabe cosas generales, pero tiene orden de no usarlas.'],
        ]}
      />
    </>
  );
}

export function UsingDocuments() {
  return (
    <>
      <p className="lead">
        En <Link to="/documentos">Documentos</Link> está todo lo que subiste. Es el material del que
        salen las respuestas.
      </p>
      <h2>Qué se puede subir</h2>
      <ul>
        <li>
          <strong>PDF</strong> con texto. Si podés seleccionar las palabras con el mouse, sirve. Un
          escaneo es una foto y todavía no se puede leer.
        </li>
        <li>
          <strong>DOCX</strong>, el formato de Word. Se leen los párrafos y las tablas. Los
          encabezados, los pies de página y las notas al pie, no.
        </li>
        <li>
          <strong>TXT</strong>, texto simple.
        </li>
      </ul>
      <p>Cada archivo puede pesar hasta 15 MB, y podés soltar varios juntos. Si uno falla, los demás siguen.</p>
      <h2>Los estados</h2>
      <dl className="states">
        <dt className="status processing">Procesando</dt>
        <dd>
          Se está leyendo. Podés salir de la página: el trabajo sigue igual. Si te quedás, el estado
          cambia solo.
        </dd>
        <dt className="status ready">Listo</dt>
        <dd>Ya se puede usar en el chat.</dd>
        <dt className="status failed">Falló</dt>
        <dd>
          No se pudo leer. Debajo aparece el motivo, y el capítulo{' '}
          <Link to="/manual/problemas">Cuando algo falla</Link> dice qué hacer en cada caso.
        </dd>
      </dl>
      <h2>Qué podés hacer con cada uno</h2>
      <ul>
        <li>
          <strong>Preguntar sobre este documento.</strong> Abre un chat que usa solo ese archivo.
        </li>
        <li>
          <strong>Ver resumen.</strong> Se redacta la primera vez que lo pedís y queda guardado. Las
          siguientes aparece al instante.
        </li>
        <li>
          <strong>Editar.</strong> Cambia el título y las etiquetas. El archivo no se toca.
        </li>
        <li>
          <strong>Volver a procesar.</strong> Lee el archivo de nuevo. Sirve si falló por un problema
          pasajero. El resumen guardado se descarta.
        </li>
        <li>
          <strong>Borrar.</strong> Elimina el archivo y su contenido, y deja de usarse en el chat. No
          se puede deshacer. Las conversaciones que ya lo citaron conservan esos fragmentos: si
          también querés eliminarlos, borrá la conversación.
        </li>
      </ul>
      <h2>El buscador de esta pantalla</h2>
      <p>
        Busca las letras que escribís en el título, la descripción y las etiquetas. No mira adentro de
        los documentos: para eso están <Link to="/buscar">Buscar</Link> y el chat. Por eso conviene poner títulos claros y etiquetas
        como "legales" o "2026".
      </p>
      <Quiz
        question="Borraste un documento, pero una conversación vieja todavía muestra un fragmento suyo. ¿Por qué?"
        correct={2}
        options={[
          ['Porque el borrado tarda un rato', 'El borrado es inmediato.'],
          ['Porque el archivo sigue en el sistema', 'El archivo y su contenido ya no están.'],
          ['Porque cada respuesta guarda una copia de los fragmentos que usó', 'Así siempre podés ver en qué se basó. Desaparece cuando borrás la conversación.'],
        ]}
      />
    </>
  );
}

export function UsingSearch() {
  return (
    <>
      <p className="lead">
        <Link to="/buscar">Buscar</Link> encuentra las partes de tus documentos que hablan de un tema,
        aunque usen otras palabras.
      </p>
      <h2>Qué muestra</h2>
      <p>
        Escribís una idea, como "cuántos días de descanso tengo", y aparecen los 10{' '}
        <Term id="fragmento">fragmentos</Term> más parecidos, con su documento y, en los PDF, la página.
        Los primeros son los más cercanos. Busca en todos los documentos que podés ver y que estén
        listos.
      </p>
      <h2>Siempre muestra algo</h2>
      <p>
        Los resultados son los más parecidos que haya, aunque no hablen de lo que buscás. Que aparezcan 10
        no quiere decir que los 10 sirvan. Si ya el primero no tiene que ver, lo más probable es que el
        tema no esté en tus documentos.
      </p>
      <h2>Tres formas de encontrar algo</h2>
      <ul>
        <li>
          <strong>Sabés cómo se llama el documento.</strong> Usá el buscador de{' '}
          <Link to="/documentos">Documentos</Link>, que mira títulos y etiquetas y no gasta consultas.
        </li>
        <li>
          <strong>Querés ver qué dicen los textos sobre un tema.</strong> Usá Buscar. Te muestra los
          originales y sacás tus propias conclusiones.
        </li>
        <li>
          <strong>Querés una respuesta.</strong> Usá el <Link to="/chat">Chat</Link>. Hace una búsqueda
          parecida y además redacta, o te avisa si no alcanza para responder.
        </li>
      </ul>
      <p>
        Cada búsqueda cuenta como una consulta, igual que una pregunta. El motivo está en{' '}
        <Link to="/manual/significado">El significado en números</Link>.
      </p>
      <Quiz
        question="Buscás &quot;garantía del auto&quot; y aparecen 10 fragmentos sobre alquileres. ¿Qué significa?"
        correct={2}
        options={[
          ['Que la búsqueda falló', 'Funcionó: mostró lo más parecido que encontró.'],
          ['Que hay que cambiar las palabras hasta acertar', 'La búsqueda compara significados, así que probar sinónimos cambia poco.'],
          ['Que probablemente ningún documento hable de eso', 'Siempre aparecen los más parecidos, aunque estén lejos del tema.'],
        ]}
      />
    </>
  );
}

export function UsingAdmin() {
  return (
    <>
      <p className="lead">
        Quien tiene el <Term id="rol">rol</Term> de administrador ve una sección más, Administración. Este
        capítulo también le sirve al resto, para saber qué se puede ver de su cuenta.
      </p>
      <h2>Qué hay en Administración</h2>
      <ul>
        <li>
          <strong>Números generales.</strong> Cuántos usuarios, documentos y conversaciones hay, cuántos
          documentos fallaron, cuánto ocupan los archivos y cuántas preguntas se hicieron en los últimos
          7 días.
        </li>
        <li>
          <strong>Actividad de los últimos 7 días.</strong> Cuántas veces se usó cada parte, cuántas
          fallaron, cuánto tardaron y cuánto se consumió de la inteligencia artificial. Son totales: no
          dicen quién hizo cada cosa ni qué preguntó.
        </li>
        <li>
          <strong>Usuarios.</strong> El nombre, el correo y el rol de cada persona, y cuántos documentos
          subió. Al tocar un nombre se ven solo los suyos.
        </li>
        <li>
          <strong>Documentos de todos.</strong> Con su dueño. Se pueden abrir, editar, volver a procesar
          y borrar.
        </li>
      </ul>
      <h2>Qué no se ve</h2>
      <p>
        Las conversaciones ajenas. Se cuentan, pero nadie puede leerlas, tampoco un administrador. Y las
        contraseñas, que están guardadas aparte, en <Term id="keycloak">Keycloak</Term>.
      </p>
      <h2>El resto de la aplicación también cambia</h2>
      <p>
        Para un administrador, Inicio, Documentos, Buscar y el chat incluyen los documentos de todas las
        personas. Si querés una respuesta basada solo en los tuyos, elegilos al empezar la conversación.
      </p>
      <h2>Quién da y quita el rol</h2>
      <p>
        Se hace en Keycloak, no desde esta aplicación. El cambio viaja en el{' '}
        <Term id="token">token</Term>, así que se nota cuando la persona recibe uno nuevo: como mucho a
        los 15 minutos, o al volver a ingresar.
      </p>
      <Quiz
        question="¿Qué puede ver un administrador de tu cuenta?"
        correct={0}
        options={[
          ['Tus documentos, pero no tus conversaciones', 'De tus conversaciones solo se sabe cuántas hay entre todas las personas.'],
          ['Todo, incluidas las conversaciones', 'Las conversaciones son privadas, también para los administradores.'],
          ['Solo cuántos documentos subiste', 'También puede abrirlos. Tenelo en cuenta antes de subir algo personal.'],
        ]}
      />
    </>
  );
}

export function UsingChat() {
  return (
    <>
      <p className="lead">
        En el <Link to="/chat">Chat</Link> preguntás como le preguntarías a una persona que leyó todos
        tus documentos.
      </p>
      <h2>Elegir de dónde sale la respuesta</h2>
      <p>
        Al empezar una conversación podés marcar uno o más documentos. Si no marcás ninguno, se usan
        todos los que estén listos, incluso los que subas más adelante. La elección vale para toda la
        conversación: para cambiarla, empezá una nueva.
      </p>
      <h2>Preguntas que funcionan bien</h2>
      <div className="compare">
        <div>
          <strong className="failed">Difícil de responder</strong>
          <p>"Vacaciones"</p>
          <p>"Contame todo"</p>
          <p>"¿Está bien el contrato?"</p>
        </div>
        <div>
          <strong className="ready">Mejor así</strong>
          <p>"¿Cuántos días de vacaciones tengo si trabajo media jornada?"</p>
          <p>"¿Qué obligaciones tiene el inquilino?"</p>
          <p>"¿Qué dice el contrato sobre las multas por atraso?"</p>
        </div>
      </div>
      <p>
        Cuanto más concreta es la pregunta, más fácil es encontrar el fragmento que la responde. No
        hace falta usar las mismas palabras del documento. El porqué está en{' '}
        <Link to="/manual/significado">El significado en números</Link>.
      </p>
      <h2>Repreguntar</h2>
      <p>
        Dentro de una conversación podés seguir con "¿y en ese caso?" o "¿y los demás?". Se tienen en
        cuenta los últimos 6 mensajes, contando los tuyos y las respuestas. Si cambiás de tema, conviene
        empezar una conversación nueva.
      </p>
      <h2>Las fuentes</h2>
      <p>
        Debajo de cada respuesta hay un botón con las fuentes. Muestra el texto exacto que se usó, el
        documento y, en los PDF, la página. <strong>Revisalas siempre que la respuesta importe.</strong>{' '}
        Garantizan que hay un texto real detrás, pero el modelo puede haberlo interpretado mal.
      </p>
      <h2>Modo agente</h2>
      <p>
        Para preguntas que se responden con una sola búsqueda, dejalo apagado: es más rápido. Encendelo
        cuando haga falta más de un paso, por ejemplo:
      </p>
      <ul>
        <li>"¿Qué documentos subí este mes?"</li>
        <li>"Resumí los dos últimos informes y compará sus conclusiones."</li>
        <li>"De los que tienen la etiqueta legales, ¿cuál habla de garantías?"</li>
      </ul>
      <h2>Tus límites</h2>
      <p>
        Cada persona puede hacer 10 consultas por minuto y 200 por día, sumando preguntas, búsquedas y resúmenes.
        También puede subir o volver a procesar 30 archivos por hora. Son los valores iniciales: quien
        administra el sistema puede cambiarlos.
      </p>
      <Quiz
        question="¿Cuál de estos pedidos necesita el modo agente?"
        correct={0}
        options={[
          ['"¿Qué documentos subí esta semana?"', 'Hay que mirar la lista de documentos, y eso solo lo hace el agente.'],
          ['"¿Cuánto es la multa por atraso?"', 'Alcanza con una búsqueda. El modo normal la responde más rápido.'],
          ['"¿Quién firma el contrato?"', 'Es un dato puntual: con una búsqueda se encuentra.'],
        ]}
      />
    </>
  );
}
