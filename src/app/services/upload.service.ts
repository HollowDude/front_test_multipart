import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { BehaviorSubject, firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { DbService } from './db.service';
import { v4 as uuidv4 } from 'uuid'; 

@Injectable({
  providedIn: 'root'
})
export class UploadService {
  public progress$ = new BehaviorSubject<number>(0);
  public status$ = new BehaviorSubject<string>('idle'); 
  public currentFileId$ = new BehaviorSubject<string | null>(null);

  private CHUNK_SIZE = 5 * 1024 * 1024; // 5MB
  private stopSignal = false;

  constructor(private http: HttpClient, private db: DbService) {
    this.checkPendingUploads();
  }

  async processFile(file: File) {
    const fileId = uuidv4(); // ID interno local
    const totalChunks = Math.ceil(file.size / this.CHUNK_SIZE);
    const chunks: Blob[] = [];

    for (let i = 0; i < totalChunks; i++) {
      const start = i * this.CHUNK_SIZE;
      const end = Math.min(start + this.CHUNK_SIZE, file.size);
      chunks.push(file.slice(start, end));
    }

    const initialState = {
      fileId,
      fileName: file.name,
      uploadId: null, 
      chunks, 
      totalChunks,
      uploadedParts: [],
      status: 'pending'
    };

    await this.db.saveUploadState(initialState);
    this.currentFileId$.next(fileId);
    this.status$.next('pending');
    return fileId;
  }

  async startUpload(fileId: string) {
    this.stopSignal = false;
    let state = await this.db.getUploadState(fileId);
    if (!state) return;

    this.status$.next('uploading');
    
    try {
      // Paso A: Obtener Upload ID si no existe
      if (!state.uploadId) {
        const headers = this.getAuthHeaders();
        // Llamada al backend para iniciar
        const initResponse: any = await firstValueFrom(
          this.http.post(`${environment.apiUrl}/multipart-upload/begin/`, { filename: state.fileName }, { headers })
        );
        state.uploadId = initResponse.upload_id;
        await this.db.saveUploadState(state);
      }

      
      const partsUploadedCount = state.uploadedParts.length;
      
      for (let i = partsUploadedCount; i < state.totalChunks; i++) {
        if (this.stopSignal) {
          this.status$.next('paused');
          return;
        }

        const partNumber = i + 1;
        const chunk = state.chunks[i];

        const presignedRes: any = await firstValueFrom(
          this.http.get(`${environment.apiUrl}/${state.uploadId}/generate_presigned_url/?part_number=${partNumber}`, { headers: this.getAuthHeaders() })
        );

        // 2. PUT a S3/MinIO
        const s3Response = await firstValueFrom(
            this.http.put(presignedRes.url, chunk, { 
                observe: 'response', 
                responseType: 'text'
            })
        );

        const etag = s3Response.headers.get('ETag')?.replace(/"/g, ''); 

        if (!etag) throw new Error(`No ETag received for part ${partNumber}`);

        // 3. Notificar al backend "Add Part"
        await firstValueFrom(
            this.http.post(`${environment.apiUrl}/${state.uploadId}/add_part/`, 
            { part_number: partNumber, ETag: etag }, 
            { headers: this.getAuthHeaders() })
        );

        state.uploadedParts.push({ part_number: partNumber, ETag: etag });
        
        const percent = Math.round(((i + 1) / state.totalChunks) * 100);
        this.progress$.next(percent);
        
        await this.db.saveUploadState(state);
      }

      // Paso C: Completar
      await firstValueFrom(
        this.http.post(`${environment.apiUrl}/${state.uploadId}/complete/`, 
        { parts: state.uploadedParts }, 
        { headers: this.getAuthHeaders() })
      );

      state.status = 'completed';
      state.chunks = []; 
      await this.db.saveUploadState(state);
      
      this.status$.next('completed');
      this.progress$.next(100);

    } catch (error) {
      console.error('Upload error', error);
      this.status$.next('error');
    }
  }

  pause() {
    this.stopSignal = true;
    this.status$.next('paused');
  }

  async resume() {
    const id = this.currentFileId$.value;
    if (id) this.startUpload(id);
  }

  async cancel() {
    this.stopSignal = true;
    const id = this.currentFileId$.value;
    if (id) {
        await this.db.deleteUpload(id);
        this.currentFileId$.next(null);
        this.status$.next('idle');
        this.progress$.next(0);
    }
  }

  // Recuperar sesión anterior si se cerró el navegador
  async checkPendingUploads() {
    const uploads = await this.db.getAllUploads();
    // Tomamos el último pendiente (lógica simplificada)
    const pending = uploads.find(u => u.status !== 'completed');
    if (pending) {
      this.currentFileId$.next(pending.fileId);
      this.progress$.next(Math.round((pending.uploadedParts.length / pending.totalChunks) * 100));
      this.status$.next('paused'); 
    }
  }

  private getAuthHeaders() {
    return new HttpHeaders({
      'Authorization': `Bearer ${environment.staticToken}`,
      // 'Content-Type': 'application/json' // Angular lo pone auto si el body es objeto
    });
  }
}