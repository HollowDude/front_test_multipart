import { Injectable, Inject, PLATFORM_ID } from '@angular/core'; // Importar PLATFORM_ID
import { isPlatformBrowser } from '@angular/common';
import { openDB, DBSchema, IDBPDatabase } from 'idb';

interface PictaDB extends DBSchema {
  uploads: {
    key: string;
    value: {
      fileId: string;
      fileName: string;
      uploadId: string | null;
      chunks: Blob[];
      totalChunks: number;
      uploadedParts: any[]; 
      status: 'pending' | 'uploading' | 'paused' | 'completed' | 'error';
    };
  };
}

@Injectable({
  providedIn: 'root'
})
export class DbService {
  private dbPromise: Promise<IDBPDatabase<PictaDB>> | null = null;

  constructor(@Inject(PLATFORM_ID) private platformId: Object) {
    if (isPlatformBrowser(this.platformId)) {
      this.dbPromise = openDB<PictaDB>('PictaStorage', 1, {
        upgrade(db) {
          db.createObjectStore('uploads', { keyPath: 'fileId' });
        },
      });
    } else {
        console.log("IndexedDB no inicializada en el servidor (SSR).");
    }
  }

  async saveUploadState(state: any) {
    if (!this.dbPromise) return; 
    return (await this.dbPromise).put('uploads', state);
  }

  async getUploadState(fileId: string) {
    if (!this.dbPromise) return null; // Si estamos en el servidor, salimos
    return (await this.dbPromise).get('uploads', fileId);
  }

  async getAllUploads() {
    if (!this.dbPromise) return []; // Si estamos en el servidor, devolvemos un array vacío
    return (await this.dbPromise).getAll('uploads');
  }

  async deleteUpload(fileId: string) {
    if (!this.dbPromise) return; // Si estamos en el servidor, salimos
    return (await this.dbPromise).delete('uploads', fileId);
  }
}