/** Ofrece al navegador guardar un archivo recibido de la API (p. ej. el KML de un proyecto). */
export function guardarArchivo(nombre: string, contenido: Blob): void {
  const url = URL.createObjectURL(contenido);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  // La descarga ya empezó: se libera la memoria del archivo en el siguiente ciclo.
  setTimeout(() => URL.revokeObjectURL(url));
}
