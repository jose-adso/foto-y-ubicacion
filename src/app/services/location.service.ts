import { Injectable } from '@angular/core';
import { Geolocation, PositionOptions } from '@capacitor/geolocation';

@Injectable({
  providedIn: 'root'
})
export class LocationService {
  async getCurrentPosition(): Promise<{ lat: number; lng: number }> {
    try {
      // Intentar con el plugin de Capacitor primero (nativo/web si está disponible)
      const position = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 });
      return { lat: position.coords.latitude, lng: position.coords.longitude };
    } catch (err) {
      // Si falla el plugin (por ejemplo "Not implemented on web"), intentar fallback con navigator.geolocation (web)
      console.warn('Geolocation plugin falló, intentando fallback navigator.geolocation', err);
      if (typeof navigator !== 'undefined' && (navigator as any).geolocation) {
        return await new Promise((resolve, reject) => {
          (navigator as any).geolocation.getCurrentPosition(
            (pos: GeolocationPosition) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            (error: GeolocationPositionError) => reject(error),
            { enableHighAccuracy: true, timeout: 10000 }
          );
        });
      }
      console.error('Error getting location', err);
      throw err;
    }
  }

  async watchPosition(
    callback: (pos: { lat: number; lng: number }) => void,
    options?: PositionOptions
  ): Promise<string | null> {
    try {
      // Comprobar/solicitar permisos antes de iniciar el watch (evita fallos en nativo)
      const currentPerm = await Geolocation.checkPermissions();
      if ((currentPerm as any).location !== 'granted') {
        const reqPerm = await Geolocation.requestPermissions();
        if ((reqPerm as any).location !== 'granted') {
          console.warn('Permisos de ubicación denegados para watchPosition');
          return null;
        }
      }

      const id = await Geolocation.watchPosition(options || { enableHighAccuracy: true }, (position, err) => {
        if (err) {
          console.error('watchPosition error', err);
          return;
        }
        if (position) {
          callback({ lat: position.coords.latitude, lng: position.coords.longitude });
        }
      });
      return id ? String(id) : null;
    } catch (err) {
      console.error('Error starting watch', err);
      return null;
    }
  }

  async clearWatch(watchId: string) {
    try {
      await Geolocation.clearWatch({ id: watchId });
    } catch (err) {
      console.error('Error clearing watch', err);
    }
  }
}