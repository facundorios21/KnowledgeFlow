import { keycloak } from '../auth';

export function Welcome({ failed }: { failed: boolean }) {
  return (
    <main className="welcome">
      <div className="pitch">
        <p className="brand">
          Knowledge<mark>Flow</mark>
        </p>
        <h1>Preguntales a tus documentos</h1>
        <p>Subí tus PDF, DOCX o TXT y obtené respuestas con el fragmento exacto que las respalda.</p>
        {failed && (
          <p className="error" role="alert">
            No se pudo conectar con el servicio de ingreso. Revisá que Keycloak esté encendido y
            recargá la página.
          </p>
        )}
        <div className="row">
          <button className="primary" disabled={failed} onClick={() => void keycloak.login()}>
            Ingresar
          </button>
          <button disabled={failed} onClick={() => void keycloak.register()}>
            Crear cuenta
          </button>
        </div>
      </div>
      <figure className="sample" aria-label="Ejemplo de una respuesta con su fuente">
        <p className="bubble">¿Cuántos días de vacaciones tengo?</p>
        <p className="reply">Con jornada completa, 14 días por año.</p>
        <blockquote>
          Vacaciones. <mark>El personal de jornada completa tiene 14 días de vacaciones por año.</mark>{' '}
          El personal de jornada parcial tiene 7 días.
          <footer>Reglamento interno, página 3</footer>
        </blockquote>
        <figcaption>Ejemplo</figcaption>
      </figure>
    </main>
  );
}
