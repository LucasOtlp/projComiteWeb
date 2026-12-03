import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { Subscription, filter } from 'rxjs';
import { MaisonListComponent } from './components/maison-list/maison-list.component';
import { MaisonMapComponent } from './components/maison-map/maison-map.component';
import { PassageModalComponent } from './components/passage-modal/passage-modal.component';
import { TourneesCsvModalComponent } from './components/tournees-csv-modal/tournees-csv-modal.component';
import type { MaisonPassage, StatutMaison } from './models/comite.models';
import { TourneeStoreService } from './services/tournee-store.service';
import { formatMontant } from './utils/maison-presentation';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

@Component({
  selector: 'app-root',
  imports: [
    CommonModule,
    FormsModule,
    MaisonMapComponent,
    MaisonListComponent,
    PassageModalComponent,
    TourneesCsvModalComponent,
  ],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit, OnDestroy {
  protected readonly store = inject(TourneeStoreService);
  private readonly swUpdate = inject(SwUpdate, { optional: true });

  protected readonly vueActive = signal<'carte' | 'liste'>('carte');
  protected readonly maisonSelectionnee = signal<MaisonPassage | null>(null);
  protected readonly maisonFocusCarte = signal<MaisonPassage | null>(null);
  protected readonly modalTourneesOuverte = signal(false);
  protected readonly enLigne = signal(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  protected readonly miseAJourDisponible = signal(false);
  protected readonly promptInstall = signal<BeforeInstallPromptEvent | null>(null);

  private swSubscription: Subscription | null = null;
  private readonly onOnline = () => this.enLigne.set(true);
  private readonly onOffline = () => this.enLigne.set(false);
  private readonly onBeforeInstallPrompt = (event: Event) => {
    event.preventDefault();
    this.promptInstall.set(event as BeforeInstallPromptEvent);
  };

  ngOnInit(): void {
    void this.store.init();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
      window.addEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    }

    if (this.swUpdate?.isEnabled) {
      this.swSubscription = this.swUpdate.versionUpdates
        .pipe(filter((evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY'))
        .subscribe(() => {
          this.miseAJourDisponible.set(true);
        });
    }
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener('beforeinstallprompt', this.onBeforeInstallPrompt);
    }
    this.swSubscription?.unsubscribe();
  }

  protected formaterMontant(montant: number): string {
    return formatMontant(montant);
  }

  protected async onChangeAnnee(annee: number): Promise<void> {
    await this.store.changerAnnee(Number(annee));
  }

  protected async enregistrerPassage(payload: {
    statut: StatutMaison;
    montant: number;
  }): Promise<void> {
    const maison = this.maisonSelectionnee();
    if (!maison) {
      return;
    }
    await this.store.enregistrerPassage(maison.id, payload.statut, payload.montant);
    this.maisonSelectionnee.set(null);
  }

  protected localiserSurCarte(maison: MaisonPassage): void {
    this.vueActive.set('carte');
    this.maisonFocusCarte.set(maison);
  }

  protected async installerPwa(): Promise<void> {
    const prompt = this.promptInstall();
    if (!prompt) {
      return;
    }
    await prompt.prompt();
    await prompt.userChoice;
    this.promptInstall.set(null);
  }

  protected async appliquerMiseAJour(): Promise<void> {
    if (!this.swUpdate) {
      return;
    }
    await this.swUpdate.activateUpdate();
    window.location.reload();
  }
}
