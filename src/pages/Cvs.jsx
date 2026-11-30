import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FileText, LoaderCircle, Download, Plus, X, Pencil, Trash2, Upload, Sparkles, Eye, MessageSquare } from "lucide-react";
import { obtenerCvs, obtenerCv, obtenerVistaPreviaCv, descargarCv, descargarArchivoCv, crearCv, actualizarCv, eliminarCv, subirCv, generarCvIA } from "../services/cvsService";
import { obtenerMensajeErrorCv, obtenerMensajeErrorDescargaCv } from "../services/cvErrors";
import ImportarCvPerfil from "../components/ImportarCvPerfil";

const formularioVacio = {
  titulo: "",
  textoPlano: "",
  esPrincipal: false,
};

const formularioIAVacio = {
  titulo: "",
  puestoObjetivo: "",
  esPrincipal: false,
};

export default function Cvs() {
  const [parametros, setParametros] = useSearchParams();
  const cvSolicitado = parametros.get('cv');
  const [cvs, setCvs] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const [vista, setVista] = useState("listado");
  const [guardando, setGuardando] = useState(false);
  const [cvEditando, setCvEditando] = useState(null);
  const [cvEditandoVersion, setCvEditandoVersion] = useState(null);
  const [nuevoCv, setNuevoCv] = useState({ ...formularioVacio });

  const [archivoCv, setArchivoCv] = useState(null);
  const [tituloArchivo, setTituloArchivo] = useState("");
  const [subiendo, setSubiendo] = useState(false);

  const [datosIA, setDatosIA] = useState({ ...formularioIAVacio });
  const [generando, setGenerando] = useState(false);
  const [errorIA, setErrorIA] = useState("");
  const [textoRecuperadoIA, setTextoRecuperadoIA] = useState("");
  const [mensaje, setMensaje] = useState("");

  const [vistaPrevia, setVistaPrevia] = useState(null);
  const [cargandoVistaPrevia, setCargandoVistaPrevia] = useState(false);
  useEffect(() => {
    if (!cvSolicitado || cargando || error) return;
    let activo = true;
    const cv = cvs.find(item => item.id === cvSolicitado);
    const limpiar = () => setParametros(actual => { const siguiente = new URLSearchParams(actual); siguiente.delete('cv'); return siguiente; }, { replace: true });
    Promise.resolve().then(async () => {
      if (!activo) return;
      if (!cv) {
        window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'El currículum ya no está disponible.', tipo: 'info' } }));
        limpiar(); return;
      }
      setVista('listado'); setCargandoVistaPrevia(true);
      try {
        const url = await obtenerVistaPreviaCv(cv.id);
        if (!activo) { URL.revokeObjectURL(url); return; }
        setVistaPrevia({ titulo: cv.titulo, url });
      } catch {
        if (activo) window.dispatchEvent(new CustomEvent('recursiva:aviso', { detail: { mensaje: 'No se pudo abrir el currículum.', tipo: 'error' } }));
      } finally {
        if (activo) { setCargandoVistaPrevia(false); limpiar(); }
      }
    });
    return () => { activo = false; };
  }, [cvSolicitado, cargando, error, cvs, setParametros]);
  const [errorFormulario, setErrorFormulario] = useState("");
  const [cvParaEliminar, setCvParaEliminar] = useState(null);
  const [eliminando, setEliminando] = useState(false);

  // CV cuyos datos se están importando al perfil, y CV recién subido al que se le ofrece importar.
  const [cvParaImportar, setCvParaImportar] = useState(null);
  const [cvRecienSubido, setCvRecienSubido] = useState(null);



  const cargarCvs = async () => {
    try {
      setError("");
      const datos = await obtenerCvs();
      setCvs(datos);
    } catch (err) {
      setError(
        obtenerMensajeErrorCv(err, "No se pudieron cargar tus CV.")
      );
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    Promise.resolve().then(() => cargarCvs());
  }, []);

  // El chatbot puede editar un CV: al recibir su respuesta se vuelve a cargar la lista.
  useEffect(() => {
    const recargar = () => { cargarCvs(); };
    window.addEventListener('chat-respondio', recargar);
    return () => window.removeEventListener('chat-respondio', recargar);
  }, []);

  const handleModificarConChat = (cv) => {
    window.dispatchEvent(new CustomEvent('abrir-chatbot', {
      detail: { mensaje: `Quiero modificar mi CV "${cv.titulo}". ` },
    }));
  };



  const cerrarFormulario = () => {
    setErrorFormulario("");
    setVista("listado");
    setCvEditando(null);
    setCvEditandoVersion(null);
    setNuevoCv({ ...formularioVacio });
    setArchivoCv(null);
    setTituloArchivo("");
    setDatosIA({ ...formularioIAVacio });
    setErrorIA("");
    setTextoRecuperadoIA("");
    setCvRecienSubido(null);
  };

  const abrirNuevoCv = () => {
    cerrarFormulario();
    setMensaje("");
    setVista("manual");
  };

  const abrirSubida = () => {
    cerrarFormulario();
    setMensaje("");
    setVista("archivo");
  };

  const abrirGeneracionIA = () => {
    cerrarFormulario();
    setMensaje("");
    setVista("ia");
  };
  
  const mostrarNotificacion = (mensaje, tipo = "error") => {
    window.dispatchEvent(new CustomEvent('recursiva:aviso', {
      detail: { mensaje, tipo: tipo === 'success' ? 'exito' : tipo },
    }));
  };

  const handleEditar = async (cv) => {
    try {
      const completo = await obtenerCv(cv.id);

      setNuevoCv({
        titulo: completo.titulo || "",
        textoPlano: completo.textoPlano || "",
        esPrincipal: completo.esPrincipal || false,
      });

      setCvEditando(cv.id);
      setCvEditandoVersion(completo.version);
      setMensaje("");
      setVista("manual");

      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      mostrarNotificacion(obtenerMensajeErrorCv(err, "No se pudo cargar el CV."));
    }
  };

  const handleGuardarCv = async (e) => {
    e.preventDefault();

    if (!nuevoCv.titulo.trim()) {
      setErrorFormulario("Ingresá un título para el CV.");
      return;
    }

    try {
      setGuardando(true);

      if (cvEditando) {
        await actualizarCv(cvEditando, { ...nuevoCv, version: cvEditandoVersion });
      } else {
        await crearCv(nuevoCv);
      }

      await cargarCvs();
      cerrarFormulario();

      mostrarNotificacion(
        cvEditando
          ? "El currículum se actualizó correctamente."
          : "El currículum se creó correctamente.",
        'exito'
      );
    } catch (err) {
      if (err.response?.status === 409) {
        mostrarNotificacion("El CV fue modificado desde que comenzaste a editarlo. Tus cambios se conservaron. Revisá la versión actual antes de guardar nuevamente.", "advertencia");
      } else {
        mostrarNotificacion(obtenerMensajeErrorCv(err, "No se pudo guardar el CV."));
      }
    } finally {
      setGuardando(false);
    }
  };
  
  const handleEliminar = (cv) => {
    setCvParaEliminar(cv);
  };

  const confirmarEliminacion = async () => {
    if (!cvParaEliminar || eliminando) return;

    try {
      setEliminando(true);

      await eliminarCv(cvParaEliminar.id, cvParaEliminar.version);
      await cargarCvs();

      setCvParaEliminar(null);
      mostrarNotificacion("El currículum se eliminó correctamente.", "neutro");
    } catch (err) {
      if (err.response?.status === 409) {
        setCvParaEliminar(null);
        await cargarCvs();
        mostrarNotificacion("El CV fue modificado antes de confirmar su eliminación. Revisá la versión actualizada antes de volver a eliminarlo.", "advertencia");
      } else {
        mostrarNotificacion(obtenerMensajeErrorCv(err, "No se pudo eliminar el CV."));
      }
    } finally {
      setEliminando(false);
    }
  };

  const handleDescargar = async (cv) => {
    try {
      await descargarCv(cv.id, `${cv.titulo}.pdf`);
    } catch (err) {
      mostrarNotificacion(await obtenerMensajeErrorDescargaCv(err, "No se pudo descargar el PDF."));
    }
  };

  const handleDescargarOriginal = async (cv) => {
    try {
      await descargarArchivoCv(cv.id, cv.titulo);
    } catch (err) {
      mostrarNotificacion(await obtenerMensajeErrorDescargaCv(err, "No se pudo descargar el archivo original."));
    }
  };

  const handleSubirCv = async (e) => {
    e.preventDefault();
    if (subiendo) return;
    if (!archivoCv || !tituloArchivo.trim()) {
      setErrorFormulario("Completá el título y seleccioná un archivo.");
      return;
    }

    const extension = archivoCv.name.toLowerCase().split(".").pop();
    if (!["pdf", "docx"].includes(extension)) {
      setErrorFormulario("Solo podés subir archivos PDF o Word (.docx).");
      return;
    }
    if (archivoCv.size === 0) {
      setErrorFormulario("El archivo está vacío. Seleccioná otro.");
      return;
    }
    if (archivoCv.size > 5 * 1024 * 1024) {
      setErrorFormulario("El archivo no puede superar los 5 MB.");
      return;
    }

    try {
      setSubiendo(true);
      const creado = await subirCv(archivoCv, tituloArchivo.trim(), false);
      await cargarCvs();
      cerrarFormulario();
      setMensaje("El archivo se subió correctamente.");
      if (creado?.id) setCvRecienSubido({ id: creado.id, titulo: creado.titulo ?? tituloArchivo.trim() });
    } catch (err) {
      mostrarNotificacion(obtenerMensajeErrorCv(err, "No se pudo subir el CV."));
    } finally {
      setSubiendo(false);
    }
  };

  const handleGenerarIA = async (e) => {
    e.preventDefault();
    setErrorIA("");
    setTextoRecuperadoIA("");
    if (generando) return;

    if (datosIA.puestoObjetivo.length > 200) {
      setErrorIA(
        "El puesto objetivo no puede superar los 200 caracteres."
      );
      return;
    }

    try {
      setGenerando(true);

      await generarCvIA({
        titulo: datosIA.titulo.trim() || null,
        puestoObjetivo: datosIA.puestoObjetivo.trim() || null,
        esPrincipal: datosIA.esPrincipal,
      });

      await cargarCvs();
      cerrarFormulario();


    } catch (err) {
      const texto = err.response?.status === 422 && typeof err.response?.data?.textoGenerado === "string"
        ? err.response.data.textoGenerado : "";
      setTextoRecuperadoIA(texto);
      setErrorIA(obtenerMensajeErrorCv(err, "No se pudo generar el CV."));
    } finally {
      setGenerando(false);
    }
  };

  // Mismas medidas de campos y botones que Configuración de postulaciones y las demás pantallas.
  const inputClase =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100";

  const botonPrimario =
    "inline-flex items-center justify-center gap-2 bg-primary-600 text-white px-4 py-2 text-sm font-semibold rounded-lg hover:bg-primary-700 disabled:opacity-50 cursor-pointer";

  const botonSecundario =
    "inline-flex items-center justify-center gap-2 border border-slate-300 text-slate-700 px-4 py-2 text-sm font-semibold rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer";
  
  const handleVistaPrevia = async (cv) => {
    try {
      setCargandoVistaPrevia(true);

      const url = await obtenerVistaPreviaCv(cv.id);

      setVistaPrevia({
        titulo: cv.titulo,
        url,
      });
    } catch (err) {
      mostrarNotificacion(
        await obtenerMensajeErrorDescargaCv(err, "No se pudo cargar la vista previa.")
      );
    } finally {
      setCargandoVistaPrevia(false);
    }
  };

  const cerrarVistaPrevia = () => {
    if (vistaPrevia?.url) {
      URL.revokeObjectURL(vistaPrevia.url);
    }

    setVistaPrevia(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-6">
      {/* Encabezado: mismas medidas que Empleos, Postulaciones y Recomendaciones */}
      <section className="bg-gradient-to-r from-primary-700 via-primary-600 to-accent-700 text-white">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/15 px-4 py-1.5 text-sm font-medium mb-5">
            <FileText size={16} />
            Tu perfil profesional comienza acá
          </span>

          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Tu experiencia, tu próximo gran paso.
          </h1>

          <p className="mt-1 max-w-3xl text-sm text-primary-100">
            Creá, administrá y potenciá tus currículums con ayuda
            de la inteligencia artificial.
          </p>
        </div>
      </section>

      {/* El listado usa todo el ancho (como el resto de las páginas de listado); los formularios, un ancho de lectura. */}
      <div
        onChangeCapture={() => { if (errorFormulario) setErrorFormulario(""); }}
        className={`mx-auto w-full px-4 pt-4 sm:px-6 ${
          vista === "listado" ? "max-w-[1440px]" : "max-w-4xl"
        }`}
      >
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Mis currículums
        </h2>

        <p className="mt-1 mb-4 text-xs text-slate-500">
          Administrá tus CV y preparalos para tus postulaciones.
        </p>

        {vista !== "listado" && errorFormulario && <p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{errorFormulario}</p>}
        {vista === "listado" && (
          <>
            <div className="flex flex-wrap gap-3 mb-4">
              <button
                type="button"
                onClick={abrirNuevoCv}
                className={`accion-principal ${botonPrimario}`}
              >
                <Plus size={17} />
                Crear CV
              </button>

              <button
                type="button"
                onClick={abrirSubida}
                className="accion-navegacion inline-flex items-center gap-2 border border-primary-600 text-primary-600 px-4 py-2 text-sm font-semibold rounded-lg hover:bg-primary-50 cursor-pointer"
              >
                <Upload size={17} />
                Subir CV
              </button>

              <button
                type="button"
                onClick={abrirGeneracionIA}
                className="accion-ia-principal borde-ia inline-flex items-center gap-2 text-violet-700 font-semibold px-4 py-2 text-sm rounded-lg cursor-pointer"
              >
                <Sparkles size={17} />
                Generar con IA
              </button>
            </div>

            {mensaje && (
              <div
                role="status"
                className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"
              >
                {mensaje}
                {cvRecienSubido && (
                  <div className="mt-3 flex flex-wrap items-center gap-3 text-slate-700">
                    <span>¿Querés que la IA lea el CV y te proponga datos para tu perfil laboral?</span>
                    <button
                      type="button"
                      onClick={() => { setCvParaImportar(cvRecienSubido); setCvRecienSubido(null); }}
                      className="accion-ia-secundaria borde-ia inline-flex items-center gap-2 px-4 py-2 rounded-lg text-violet-700 font-medium text-sm cursor-pointer"
                    >
                      <Sparkles size={16} />
                      Importar a mi perfil
                    </button>
                  </div>
                )}
              </div>
            )}

            {cargando && (
              <div className="flex items-center gap-2 text-slate-500">
                <LoaderCircle size={20} className="animate-spin" />
                Cargando tus CV...
              </div>
            )}

            {error && (
              <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}

            {!cargando && !error && cvs.length === 0 && (
              <div className="border border-dashed border-slate-300 rounded-xl p-10 text-center">
                <FileText
                  size={40}
                  className="mx-auto mb-3 text-slate-400"
                />
                <p className="text-slate-600">
                  Todavía no tenés currículums cargados.
                </p>
              </div>
            )}

            {!cargando && !error && cvs.length > 0 && (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {cvs.map((cv) => (
                  <div
                    key={cv.id}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start gap-3">
                      <FileText
                        size={24}
                        className="text-primary-600 shrink-0"
                      />

                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-base text-slate-900 break-words">
                          {cv.titulo}
                        </h3>

                        {cv.esPrincipal && (
                          <span className="inline-block mt-1.5 text-xs font-semibold bg-primary-100 text-primary-700 px-2.5 py-0.5 rounded-full">
                            CV principal
                          </span>
                        )}

                        <p className="text-xs text-slate-500 mt-2">
                          {cv.tieneArchivo
                            ? "Contiene un archivo adjunto"
                            : "CV sin archivo adjunto"}
                        </p>

                        
                      {/* ACCIONES DEL CURRÍCULUM */}
                        <div className="acciones-cv grid grid-cols-2 gap-2 mt-3">

                        {/* Editar */}
                        <button
                          type="button"
                          onClick={() => handleEditar(cv)}
                          className="accion-principal inline-flex items-center justify-center gap-2 px-3 py-2
                                    border border-slate-300 text-slate-700 rounded-lg
                                    hover:bg-slate-50 cursor-pointer text-sm transition-colors"
                        >
                          <Pencil size={16} />
                          Editar
                        </button>

                        {/* Modificar con el chatbot */}
                        <button
                          type="button"
                          onClick={() => handleModificarConChat(cv)}
                          className="accion-ia-principal borde-ia col-span-2 inline-flex items-center justify-center gap-2 px-3 py-2
                                    text-violet-700 font-medium rounded-lg cursor-pointer text-sm"
                        >
                          <MessageSquare size={17} />
                          Modificar con chatbot
                        </button>

                        {/* Importar los datos del CV al perfil laboral (con IA, el usuario confirma) */}
                        <button
                          type="button"
                          onClick={() => setCvParaImportar({ id: cv.id, titulo: cv.titulo })}
                          className="accion-ia-secundaria borde-ia col-span-2 inline-flex items-center justify-center gap-2 px-3 py-2
                                    text-violet-700 font-medium rounded-lg cursor-pointer text-sm"
                        >
                          <Sparkles size={17} />
                          Importar a mi perfil
                        </button>

                        {/* Vista previa */}
                        <button
                          type="button"
                          onClick={() => handleVistaPrevia(cv)}
                          disabled={cargandoVistaPrevia}
                          className="accion-enlace inline-flex items-center justify-center gap-2 px-3 py-2
                                    border border-primary-600 text-primary-600 rounded-lg
                                    hover:bg-primary-50 disabled:opacity-50 cursor-pointer
                                    text-sm transition-colors"
                        >
                          <Eye size={17} />
                          Vista previa
                        </button>

                        {/* Descargar PDF */}
                        <button
                          type="button"
                          onClick={() => handleDescargar(cv)}
                          className="accion-secundaria inline-flex items-center justify-center gap-2 px-3 py-2
                                    bg-primary-600 text-white rounded-lg hover:bg-primary-700
                                    cursor-pointer text-sm transition-colors"
                        >
                          <Download size={17} />
                          Descargar PDF
                        </button>

                        {/* Archivo original, si existe */}
                        {cv.tieneArchivo && (
                          <button
                            type="button"
                            onClick={() => handleDescargarOriginal(cv)}
                            className="accion-secundaria col-span-2 inline-flex items-center justify-center
                                      gap-2 px-3 py-2 border border-primary-300
                                      text-primary-600 rounded-lg hover:bg-primary-50
                                      cursor-pointer text-sm transition-colors"
                          >
                            <Download size={17} />
                            Descargar archivo original
                          </button>
                        )}

                        {/* Eliminar */}
                        <button
                          type="button"
                          onClick={() => handleEliminar(cv)}
                          className="accion-peligro inline-flex items-center justify-center gap-2 px-3 py-2
                                    border border-red-200 text-red-600 rounded-lg
                                    hover:bg-red-50 cursor-pointer text-sm transition-colors"
                        >
                          <Trash2 size={16} />
                          Eliminar
                        </button>

                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {vista === "manual" && (
          <form
            onSubmit={handleGuardarCv}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                {cvEditando
                  ? "Editar currículum"
                  : "Crear nuevo currículum"}
              </h2>

              <button
                type="button"
                onClick={cerrarFormulario}
                disabled={guardando}
                aria-label="Cerrar formulario"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div>
              <label
                htmlFor="tituloCv"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Título del CV
              </label>

              <input
                id="tituloCv"
                type="text"
                className={inputClase}
                value={nuevoCv.titulo}
                onChange={(e) =>
                  setNuevoCv({
                    ...nuevoCv,
                    titulo: e.target.value,
                  })
                }
                placeholder="Ej: CV Desarrollador Full Stack"
              />
            </div>

            <div>
              <label
                htmlFor="textoCv"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Contenido del CV
              </label>

              <textarea
                id="textoCv"
                rows={8}
                className={inputClase}
                value={nuevoCv.textoPlano}
                onChange={(e) =>
                  setNuevoCv({
                    ...nuevoCv,
                    textoPlano: e.target.value,
                  })
                }
                placeholder="Escribí tu experiencia, formación, habilidades..."
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={nuevoCv.esPrincipal}
                onChange={(e) =>
                  setNuevoCv({
                    ...nuevoCv,
                    esPrincipal: e.target.checked,
                  })
                }
              />
              Establecer como CV principal
            </label>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={guardando}
                className={botonPrimario}
              >
                {guardando
                  ? "Guardando..."
                  : cvEditando
                    ? "Guardar cambios"
                    : "Guardar CV"}
              </button>

              <button
                type="button"
                onClick={cerrarFormulario}
                disabled={guardando}
                className={`accion-peligro ${botonSecundario}`}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {vista === "archivo" && (
          <form
            onSubmit={handleSubirCv}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold tracking-tight text-slate-900">
                Subir currículum
              </h2>

              <button
                type="button"
                onClick={cerrarFormulario}
                disabled={subiendo}
                aria-label="Cerrar formulario"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div>
              <label
                htmlFor="tituloArchivo"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Título del CV
              </label>

              <input
                id="tituloArchivo"
                type="text"
                required
                className={inputClase}
                value={tituloArchivo}
                onChange={(e) =>
                  setTituloArchivo(e.target.value)
                }
                placeholder="Ej: CV Analista de Sistemas"
              />
            </div>

            <div>
              <label
                htmlFor="archivoCv"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Archivo PDF o Word (.docx), máximo 5 MB
              </label>

              <input
                id="archivoCv"
                type="file"
                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                required
                onChange={(e) =>
                  setArchivoCv(e.target.files?.[0] || null)
                }
                className="block w-full text-sm text-slate-600"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={subiendo}
                className={botonPrimario}
              >
                {subiendo ? (
                  <>
                    <LoaderCircle
                      size={18}
                      className="animate-spin"
                    />
                    Subiendo...
                  </>
                ) : (
                  "Guardar archivo"
                )}
              </button>

              <button
                type="button"
                onClick={cerrarFormulario}
                disabled={subiendo}
                className={`accion-peligro ${botonSecundario}`}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {vista === "ia" && (
          <form
            onSubmit={handleGenerarIA}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Sparkles
                  size={24}
                  className="text-violet-600"
                />

                <h2 className="text-xl font-bold tracking-tight text-slate-900">
                  Generar currículum con IA
                </h2>
              </div>

              <button
                type="button"
                onClick={cerrarFormulario}
                disabled={generando}
                aria-label="Cerrar formulario"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <p className="text-sm text-slate-600">
              El asistente utilizará la información de tu perfil
              laboral para redactar un currículum orientado al
              puesto que elijas.
            </p>

            <div>
              <label
                htmlFor="tituloIA"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Título del CV (opcional)
              </label>

              <input
                id="tituloIA"
                type="text"
                className={inputClase}
                placeholder="Ej: CV Desarrollador Backend"
                value={datosIA.titulo}
                onChange={(e) =>
                  setDatosIA({
                    ...datosIA,
                    titulo: e.target.value,
                  })
                }
              />
            </div>

            <div>
              <label
                htmlFor="puestoObjetivo"
                className="mb-1.5 block text-sm font-semibold text-slate-800"
              >
                Puesto objetivo (opcional)
              </label>

              <input
                id="puestoObjetivo"
                type="text"
                maxLength={200}
                className={inputClase}
                placeholder="Ej: Desarrollador .NET"
                value={datosIA.puestoObjetivo}
                onChange={(e) =>
                  setDatosIA({
                    ...datosIA,
                    puestoObjetivo: e.target.value,
                  })
                }
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={datosIA.esPrincipal}
                onChange={(e) =>
                  setDatosIA({
                    ...datosIA,
                    esPrincipal: e.target.checked,
                  })
                }
              />
              Establecer como CV principal
            </label>

            {errorIA && (
              <div
                role="alert"
                className="bg-red-50 border border-red-200 text-red-700 p-4 rounded-lg text-sm"
              >
                {errorIA}
              </div>
            )}

            {textoRecuperadoIA && (
              <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-3" aria-label="Texto de CV recuperado">
                <p className="text-sm font-semibold text-amber-900">La IA generó el texto, pero no pudo guardar el CV.</p>
                <p className="text-sm text-amber-800">Copiá el contenido antes de salir de esta pantalla. No se guardó como currículum.</p>
                <textarea aria-label="Texto generado recuperado" readOnly value={textoRecuperadoIA}
                  rows={9} className="w-full rounded-lg border border-amber-200 bg-white p-3 text-sm text-slate-800" />
                <button type="button" onClick={() => {
                    if (!navigator.clipboard?.writeText) {
                      mostrarNotificacion("La copia automática no está disponible. Seleccioná el texto manualmente.");
                      return;
                    }
                    navigator.clipboard.writeText(textoRecuperadoIA).catch(() => mostrarNotificacion("No se pudo copiar. Seleccioná el texto manualmente."));
                  }}
                  className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800">Copiar texto</button>
              </section>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={generando}
                className={`accion-ia-principal ${botonPrimario} borde-ia [--ia-fondo:var(--color-primary-600)]`}
              >
                {generando ? (
                  <>
                    <LoaderCircle
                      size={18}
                      className="animate-spin"
                    />
                    Generando CV...
                  </>
                ) : (
                  <>
                    <Sparkles size={18} />
                    Generar CV
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={cerrarFormulario}
                disabled={generando}
                className={`accion-peligro ${botonSecundario}`}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

      {vistaPrevia && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${vistaPrevia.titulo}`}
        >
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden">

            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2 min-w-0">
                <FileText
                  size={20}
                  className="text-primary-600 shrink-0"
                />
                <h2 className="font-semibold text-slate-800 truncate">
                  {vistaPrevia.titulo}
                </h2>
              </div>

              <button
                type="button"
                onClick={cerrarVistaPrevia}
                className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Cerrar vista previa"
              >
                <X size={22} />
              </button>
            </div>

            <iframe
              src={vistaPrevia.url}
              title={`Vista previa de ${vistaPrevia.titulo}`}
              className="w-full flex-1 border-0"
            />

            <div className="flex justify-end gap-3 px-5 py-3 border-t border-slate-200">
              <button
                type="button"
                onClick={cerrarVistaPrevia}
                className="px-4 py-2 text-sm font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>
            </div>

          </div>
        </div>
      )}



      {/* IMPORTAR DATOS DEL CV AL PERFIL */}
      {cvParaImportar && (
        <ImportarCvPerfil
          key={cvParaImportar.id}
          cv={cvParaImportar}
          onCerrar={() => setCvParaImportar(null)}
        />
      )}

      {/* CONFIRMAR ELIMINACIÓN */}
      {cvParaEliminar && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-eliminar-cv"
        >
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">

            <h2
              id="titulo-eliminar-cv"
              className="text-xl font-bold text-slate-800 mb-3"
            >
              ¿Eliminar currículum?
            </h2>

            <p className="text-slate-600 mb-6">
              Estás por eliminar{" "}
              <strong>{cvParaEliminar.titulo}</strong>.
              Esta acción no se puede deshacer.
            </p>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCvParaEliminar(null)}
                disabled={eliminando}
                className="px-4 py-2 rounded-lg border border-slate-300
                          hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={confirmarEliminacion}
                disabled={eliminando}
                className="accion-peligro-confirmar px-4 py-2 rounded-lg bg-red-600 text-white
                          hover:bg-red-700 disabled:opacity-50"
              >
                {eliminando ? "Eliminando..." : "Sí, eliminar"}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}