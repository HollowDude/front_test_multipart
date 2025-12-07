import { Component } from '@angular/core';
import { UploadService } from '../services/upload.service';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-upload',
  standalone: true, // Asumiendo Angular Standalone, si no, agrégalo al Module
  imports: [CommonModule], 
  templateUrl: './upload.component.html',
  styleUrls: ['./upload.component.css']
})
export class UploadComponent {
  
  constructor(public uploadService: UploadService) {}

  onFileSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      this.uploadService.processFile(file).then(() => {
        // Auto start o esperar click, aquí esperamos click
      });
    }
  }

  start() {
    const id = this.uploadService.currentFileId$.value;
    if(id) this.uploadService.startUpload(id);
  }

  resume() {
    this.uploadService.resume();
  }

  pause() {
    this.uploadService.pause();
  }

  cancel() {
    this.uploadService.cancel();
  }
}