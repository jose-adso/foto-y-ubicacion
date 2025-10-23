import { Component } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource, Photo } from '@capacitor/camera';
import { ToastController } from '@ionic/angular';
import { LocationService } from '../services/location.service';
import { FilesService } from '../services/files.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: false,
})
export class HomePage {
  photo: Photo | null = null;
  latitude: number | null = null;
  longitude: number | null = null;
  locationLoading = false;
  webcamStream: MediaStream | null = null;
  savedLocations: Array<{ lat: number; lng: number; timestamp: string }> = [];

  constructor(
    private locationService: LocationService,
    private filesService: FilesService,
    private toastCtrl: ToastController
  ) {}

  // Se ejecuta cuando la vista entra en pantalla -> capturar ubicación automáticamente y cargar guardadas
  ionViewWillEnter() {
    // No await aquí para que la vista cargue rápido; los métodos manejan su propio estado
    this.getCurrentLocation();
    this.getSavedLocations();
  }

  async takePhoto() {
    try {
      // En web el plugin abre un input file; usar Prompt como fallback.
      if (Capacitor.getPlatform() === 'web') {
        console.log('takePhoto - web branch activated');
        // Evitar abrir múltiples overlays si ya existe uno
        if (document.getElementById('webcam-overlay')) {
          console.log('takePhoto - overlay already open, aborting');
          return;
        }
        // Intentamos abrir la webcam del navegador (mejor experiencia en PC).
        // Si no está disponible, se usa el fallback del plugin (input file).
        try {
          await this.startWebcam();
        } catch (err) {
          console.warn('startWebcam falló, usando fallback Camera.getPhoto', err);
          this.photo = await Camera.getPhoto({
            quality: 90,
            allowEditing: false,
            resultType: CameraResultType.DataUrl,
            source: CameraSource.Prompt
          });
          console.log('takePhoto - photo (web fallback):', this.photo);
        }
      } else {
        // Verificar y solicitar permisos en nativo
        const permissions = await Camera.checkPermissions();
        if (permissions.camera !== 'granted') {
          const req = await Camera.requestPermissions();
          console.log('Camera.requestPermissions result:', req);
          // Si sigue sin estar concedido, informar al usuario
          if ((req as any).camera !== 'granted') {
            const toast = await this.toastCtrl.create({
              message: 'Permiso de cámara denegado. Habilítalo en la configuración del dispositivo.',
              duration: 4000,
              color: 'warning'
            });
            await toast.present();
            return;
          }
        }

        this.photo = await Camera.getPhoto({
          quality: 90,
          allowEditing: false,
          resultType: CameraResultType.Uri,
          source: CameraSource.Camera
        });
        console.log('takePhoto - photo (native):', this.photo);
      }
    } catch (err) {
      console.error('Error taking photo', err);
      const toast = await this.toastCtrl.create({
        message: 'Error al tomar la foto: ' + ((err && (err as any).message) || err),
        duration: 4000,
        color: 'danger'
      });
      await toast.present();
    }
  }

  async pickFromGallery() {
    try {
      if (Capacitor.getPlatform() === 'web') {
        // En web pedimos DataUrl para simplificar la previsualización
        this.photo = await Camera.getPhoto({
          quality: 90,
          allowEditing: false,
          resultType: CameraResultType.DataUrl,
          source: CameraSource.Photos
        });
      } else {
        this.photo = await Camera.getPhoto({
          quality: 90,
          allowEditing: false,
          resultType: CameraResultType.Uri,
          source: CameraSource.Photos
        });
      }
      console.log('pickFromGallery - photo:', this.photo);
    } catch (err) {
      console.error('Error picking photo', err);
      const toast = await this.toastCtrl.create({
        message: 'Error al seleccionar foto: ' + ((err && (err as any).message) || err),
        duration: 3500,
        color: 'danger'
      });
      await toast.present();
    }
  }

  /**
   * Web webcam helpers: crean un overlay con <video> y botones para capturar
   * Esto permite usar la cámara del PC en navegadores que soportan getUserMedia.
   */
  async startWebcam(): Promise<void> {
    if (!navigator?.mediaDevices?.getUserMedia) {
      const toast = await this.toastCtrl.create({
        message: 'Tu navegador no soporta acceso a la webcam.',
        duration: 3000,
        color: 'warning'
      });
      await toast.present();
      throw new Error('Webcam no soportada');
    }

    try {
      this.webcamStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });

      // Crear overlay
      const overlay = document.createElement('div');
      overlay.id = 'webcam-overlay';
      overlay.style.position = 'fixed';
      overlay.style.left = '0';
      overlay.style.top = '0';
      overlay.style.right = '0';
      overlay.style.bottom = '0';
      overlay.style.background = 'rgba(0,0,0,0.8)';
      overlay.style.display = 'flex';
      overlay.style.alignItems = 'center';
      overlay.style.justifyContent = 'center';
      overlay.style.zIndex = '10000';

      const container = document.createElement('div');
      container.style.width = '640px';
      container.style.maxWidth = '90%';
      container.style.background = '#fff';
      container.style.borderRadius = '8px';
      container.style.overflow = 'hidden';
      container.style.padding = '8px';
      container.style.boxSizing = 'border-box';

      const video = document.createElement('video');
      video.autoplay = true;
      video.playsInline = true;
      (video as any).muted = true;
      video.style.width = '100%';
      video.style.display = 'block';
      video.srcObject = this.webcamStream;

      const btns = document.createElement('div');
      btns.style.display = 'flex';
      btns.style.justifyContent = 'space-between';
      btns.style.marginTop = '8px';

      const captureBtn = document.createElement('button');
      captureBtn.textContent = 'Capturar';
      captureBtn.style.padding = '10px 16px';
      captureBtn.style.cursor = 'pointer';

      const closeBtn = document.createElement('button');
      closeBtn.textContent = 'Cerrar';
      closeBtn.style.padding = '10px 16px';
      closeBtn.style.cursor = 'pointer';

      captureBtn.onclick = () => this.captureWebcam(video as HTMLVideoElement, overlay);
      closeBtn.onclick = () => this.stopWebcam(overlay);

      btns.appendChild(captureBtn);
      btns.appendChild(closeBtn);

      container.appendChild(video);
      container.appendChild(btns);
      overlay.appendChild(container);
      document.body.appendChild(overlay);
    } catch (err) {
      console.error('startWebcam error', err);
      const toast = await this.toastCtrl.create({
        message: 'Error al acceder a la webcam: ' + ((err && (err as any).message) || err),
        duration: 3500,
        color: 'danger'
      });
      await toast.present();
      throw err;
    }
  }

  private async captureWebcam(video: HTMLVideoElement, overlay: HTMLElement) {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('No se pudo obtener contexto 2D del canvas');
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      // Simular la estructura mínima de CameraPhoto para que photoWebPath funcione
      this.photo = { dataUrl } as any;
      console.log('captureWebcam - photo:', this.photo);
      this.stopWebcam(overlay);
    } catch (err) {
      console.error('captureWebcam error', err);
    }
  }

  private stopWebcam(overlay?: HTMLElement) {
    try {
      if (this.webcamStream) {
        this.webcamStream.getTracks().forEach(t => t.stop());
        this.webcamStream = null;
      }
      if (overlay && overlay.parentElement) {
        overlay.parentElement.removeChild(overlay);
      }
    } catch (err) {
      console.error('stopWebcam error', err);
    }
  }

  get photoWebPath(): string | null {
    if (!this.photo) {
      return null;
    }
    // En web la imagen puede estar en dataUrl (dataUrl) o en webPath en nativo
    const anyPhoto = this.photo as any;
    // Si DataUrl está presente (DataUrl resultType) usar directamente
    if (anyPhoto.dataUrl) {
      return anyPhoto.dataUrl;
    }
    // Algunos SDKs devuelven base64String en lugar de dataUrl
    if (anyPhoto.base64String) {
      // Construir Data URL manualmente (suponiendo JPEG)
      return `data:image/jpeg;base64,${anyPhoto.base64String}`;
    }
    // Para nativos, usar webPath/uri
    return anyPhoto.webPath || anyPhoto.path || anyPhoto.uri || null;
  }

  async getCurrentLocation() {
    try {
      this.locationLoading = true;
      const pos = await this.locationService.getCurrentPosition();
      this.latitude = pos.lat;
      this.longitude = pos.lng;
    } catch (err) {
      console.error('Error obteniendo ubicación', err);
      // Mostrar feedback al usuario si falla (ej. permisos denegados)
      const rawMsg = (err && (err as any).message) ? (err as any).message : '';
      const message = rawMsg.includes('Permisos') || rawMsg.toLowerCase().includes('permission')
        ? 'Permiso de ubicación denegado. Habilítalo en la configuración del dispositivo.'
        : 'No se pudo obtener la ubicación. ' + (rawMsg || '');
      const toast = await this.toastCtrl.create({
        message,
        duration: 4500,
        color: 'danger'
      });
      await toast.present();
    } finally {
      this.locationLoading = false;
    }
  }

  /**
   * Descargar la foto desde la vista web.
   * Soporta Data URLs y URLs remotas (fetch -> blob -> descarga).
   * Llamar desde la plantilla con (click)="downloadPhoto()"
   */
  async downloadPhoto() {
    try {
      const dataUrl = this.photoWebPath;
      if (!dataUrl) {
        const toast = await this.toastCtrl.create({
          message: 'No hay foto para descargar.',
          duration: 2500,
          color: 'warning'
        });
        await toast.present();
        return;
      }

      // Si ya es un Data URL, usarlo directamente
      if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `photo_${new Date().getTime()}.jpg`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        return;
      }

      // Fallback: intentar obtener como blob (webPath remoto)
      const resp = await fetch(dataUrl as string);
      if (!resp.ok) {
        throw new Error(`Network response was not ok (${resp.status})`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `photo_${new Date().getTime()}.jpg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('downloadPhoto error', err);
      const toast = await this.toastCtrl.create({
        message: 'Error al descargar la imagen: ' + ((err && (err as any).message) || err),
        duration: 3500,
        color: 'danger'
      });
      await toast.present();
    }
  }

  // Nuevo: guardar ubicación actual
  async saveCurrentLocation() {
    try {
      if (this.latitude == null || this.longitude == null) {
        const toast = await this.toastCtrl.create({ message: 'No hay ubicación para guardar.', duration: 2000, color: 'warning' });
        await toast.present();
        return;
      }
      await this.filesService.saveLocation(this.latitude, this.longitude);
      const toast = await this.toastCtrl.create({ message: 'Ubicación guardada', duration: 1500, color: 'success' });
      await toast.present();
      await this.getSavedLocations();
    } catch (err) {
      console.error('saveCurrentLocation error', err);
      const toast = await this.toastCtrl.create({ message: 'Error guardando ubicación', duration: 2500, color: 'danger' });
      await toast.present();
    }
  }

  // Nuevo: cargar ubicaciones guardadas
  async getSavedLocations() {
    try {
      this.savedLocations = await this.filesService.getLocations();
    } catch (err) {
      console.error('getSavedLocations error', err);
      this.savedLocations = [];
    }
  }

  // Nuevo: abrir coordenadas en mapas (Google Maps web / esquema geo)
  openInMaps(lat: number | null, lng: number | null) {
    if (lat == null || lng == null) return;
    const geoUrl = `geo:${lat},${lng}?q=${lat},${lng}`;
    const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

    // En web abrir Google Maps en nueva pestaña
    if (Capacitor.getPlatform() === 'web') {
      window.open(gmapsUrl, '_blank');
      return;
    }

    // En nativo intentar esquema geo; si falla, abrir Google Maps (sistema)
    try {
      window.open(geoUrl, '_system');
    } catch (e) {
      try {
        window.open(gmapsUrl, '_system');
      } catch {
        // Último recurso: abrir en nueva pestaña (fallback seguro)
        window.open(gmapsUrl, '_blank');
      }
    }
  }
}
