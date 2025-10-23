import { Injectable } from '@angular/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { CameraPhoto } from '@capacitor/camera';

@Injectable({
  providedIn: 'root'
})
export class FilesService {
  /**
   * Convierte una URL (webPath) a base64
   */
  private async fetchAsBase64(webPath: string): Promise<string> {
    // Si ya es un Data URL (ej. "data:image/...;base64,..."), devolverlo tal cual
    if (webPath.startsWith('data:')) {
      return webPath;
    }
    try {
      const response = await fetch(webPath);
      if (!response.ok) {
        throw new Error(`Network response was not ok (${response.status})`);
      }
      const blob = await response.blob();
      // blobToBase64 devuelve un data URL (ej. "data:image/jpeg;base64,...")
      return (await this.blobToBase64(blob)) as string;
    } catch (err) {
      console.error('fetchAsBase64 failed for', webPath, err);
      throw new Error('No se pudo convertir webPath a base64: ' + err);
    }
  }

  private blobToBase64 = (blob: Blob): Promise<string | ArrayBuffer | null> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        resolve(reader.result);
      };
      reader.readAsDataURL(blob);
    });
  };

  /**
   * Obtiene la representación base64 de una CameraPhoto
   */
  async readAsBase64(cameraPhoto: CameraPhoto): Promise<string> {
    // Si el plugin ya nos da base64String:
    if ((cameraPhoto as any).base64String) {
      return (cameraPhoto as any).base64String;
    }

    if (cameraPhoto.dataUrl) {
      // dataUrl incluye prefijo "data:image/..;base64,...."
      const parts = cameraPhoto.dataUrl.split(',');
      return parts[1];
    }

    // Fallback: obtener desde webPath
    if (cameraPhoto.webPath) {
      const dataUrl = await this.fetchAsBase64(cameraPhoto.webPath);
      // dataUrl es como "data:image/jpeg;base64,...."
      const parts = (dataUrl as string).split(',');
      return parts[1];
    }

    throw new Error('No se pudo obtener base64 de la imagen');
  }

  /**
   * Guarda una CameraPhoto en el sistema de archivos y devuelve su URI
   */
  async savePhoto(cameraPhoto: CameraPhoto, fileName?: string): Promise<string> {
    const base64Data = await this.readAsBase64(cameraPhoto);
    const path = fileName || `photo_${new Date().getTime()}.jpeg`;
    const saved = await Filesystem.writeFile({
      path,
      data: base64Data,
      directory: Directory.Data
    });
    return saved.uri;
  }

  /**
   * Lee un archivo guardado y devuelve un dataUrl listo para usar en <img src="...">
   */
  async readFileAsDataUrl(path: string): Promise<string> {
    const file = await Filesystem.readFile({
      path,
      directory: Directory.Data
    });
    return `data:image/jpeg;base64,${file.data}`;
  }

  /**
   * Elimina un archivo del directorio de datos
   */
  async deleteFile(path: string): Promise<void> {
    await Filesystem.deleteFile({
      path,
      directory: Directory.Data
    });
  }

  /**
   * Lista archivos en un directorio (Directory.Data)
   */
  async listFiles(path = ''): Promise<string[]> {
  const res = await Filesystem.readdir({
    path,
    directory: Directory.Data
  });
  return (res.files as any).map((f: any) => (typeof f === 'string' ? f : f.name));
}
 
  /**
   * Convierte un Blob a texto (UTF-8)
   */
  private blobToText(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Error leyendo Blob como texto'));
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(blob);
    });
  }
 
  /**
   * Guarda una ubicación (lat,lng) en locations.json (append)
   */
  async saveLocation(lat: number, lng: number, fileName = 'locations.json'): Promise<void> {
    try {
      let list: any[] = [];
      try {
        const existing = await Filesystem.readFile({ path: fileName, directory: Directory.Data });
        if (existing && existing.data != null) {
          // Asegurarnos de trabajar con string
          let dataStr: string;
          if (typeof existing.data === 'string') {
            dataStr = existing.data;
          } else {
            // Si por alguna razón la API devolvió un Blob u otro tipo, convertir a texto
            dataStr = await this.blobToText(existing.data as Blob);
          }
 
          // Intentar parsear directamente (puede ser JSON o un dataURL)
          try {
            list = JSON.parse(dataStr);
          } catch {
            // Si no es JSON directo, probar si es un data URL y extraer la parte base64
            try {
              const maybeBase64 = dataStr.includes(',') ? dataStr.split(',')[1] : dataStr;
              const decoded = atob(maybeBase64);
              list = JSON.parse(decoded);
            } catch {
              // No se pudo parsear -> lista vacía
              list = [];
            }
          }
        }
      } catch (e) {
        // Archivo probablemente no exista aún
        list = [];
      }
      list.push({ lat, lng, timestamp: new Date().toISOString() });
      // Guardar como base64 para asegurar compatibilidad entre plataformas (web usa base64 internamente)
      const jsonStr = JSON.stringify(list);
      // Usar btoa en entornos web; envolver con encodeURIComponent/unescape para soportar UTF-8 correctamente
      const dataToWrite = typeof btoa !== 'undefined'
        ? btoa(unescape(encodeURIComponent(jsonStr)))
        : '';
      await Filesystem.writeFile({ path: fileName, data: dataToWrite, directory: Directory.Data });
    } catch (err) {
      console.error('saveLocation error', err);
      throw err;
    }
  }
 
  /**
   * Lee todas las ubicaciones guardadas
   */
  async getLocations(fileName = 'locations.json'): Promise<any[]> {
    try {
      const file = await Filesystem.readFile({ path: fileName, directory: Directory.Data });
      if (file && file.data != null) {
        let dataStr: string;
        if (typeof file.data === 'string') {
          dataStr = file.data;
        } else {
          dataStr = await this.blobToText(file.data as Blob);
        }

        // Si parece ser base64 puro (no comienza con { o [), decodificar primero
        try {
          const trimmed = dataStr.trim();
          if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
            // decodeURIComponent(escape(...)) maneja correctamente UTF-8 después de atob
            const decoded = typeof atob !== 'undefined' ? decodeURIComponent(escape(atob(trimmed))) : '';
            return JSON.parse(decoded);
          }
        } catch (e) {
          // Ignorar y seguir intentando parsear directamente
        }

        // Intentar parsear directamente (JSON)
        try {
          return JSON.parse(dataStr);
        } catch {
          // Si falló, intentar decodificar como data URL o base64 con prefijo
          try {
            const maybeBase64 = dataStr.includes(',') ? dataStr.split(',')[1] : dataStr;
            const decoded = typeof atob !== 'undefined' ? decodeURIComponent(escape(atob(maybeBase64))) : '';
            return JSON.parse(decoded);
          } catch {
            return [];
          }
        }
      }
      return [];
    } catch (err) {
      // Archivo no existe o error -> retornar lista vacía
      return [];
    }
  }
}