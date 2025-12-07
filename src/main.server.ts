import 'zone.js';        // <- Asegúrate de esto al principio
import { bootstrapApplication, BootstrapContext } from '@angular/platform-browser';
import { provideServerRendering } from '@angular/ssr';
import { AppComponent } from './app/app';

export default function bootstrap(context: BootstrapContext) {
  return bootstrapApplication(AppComponent, {
    providers: [
      provideServerRendering()
    ]
  }, context);
}
