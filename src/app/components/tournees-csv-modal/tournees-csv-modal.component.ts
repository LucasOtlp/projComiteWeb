import { CommonModule } from '@angular/common';
import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CsvImportPreview } from '../../models/comite.models';
import { TourneeStoreService } from '../../services/tournee-store.service';
import { formatMontant } from '../../utils/maison-presentation';

@Component({
  selector: 'app-tournees-csv-modal',
  imports: [CommonModule, FormsModule],
  templateUrl: './tournees-csv-modal.component.html',
})
export class TourneesCsvModalComponent {
  protected readonly store = inject(TourneeStoreService);
  readonly closeModal = output<void>();

  protected readonly nouvelleAnnee = signal<number>(this.suggestNextYear());
  protected readonly erreur = signal<string | null>(null);
  protected readonly messageSucces = signal<string | null>(null);
  protected readonly apercuImport = signal<CsvImportPreview | null>(null);
  protected readonly importEnCours = signal(false);

  protected readonly peutPartager = computed(() => this.store.canShareFile());
  protected readonly listeAnneesTexte = computed(() =>
    this.store
      .tournees()
      .map((t) => t.annee)
      .sort((a, b) => a - b)
      .join(', '),
  );

  private suggestNextYear(): number {
    const annees = this.store.tournees().map((t) => t.annee);
    const max = annees.length > 0 ? Math.max(...annees) : new Date().getFullYear();
    return max + 1;
  }

  protected formaterMontant(montant: number): string {
    return formatMontant(montant);
  }

  protected async selectionnerAnnee(annee: number): Promise<void> {
    this.erreur.set(null);
    this.messageSucces.set(null);
    await this.store.changerAnnee(annee);
    this.messageSucces.set(`Tournée ${annee} affichée.`);
  }

  protected async creerNouvelleTournee(): Promise<void> {
    this.erreur.set(null);
    this.messageSucces.set(null);

    try {
      const annee = this.nouvelleAnnee();
      await this.store.creerTournee(annee);
      this.nouvelleAnnee.set(this.suggestNextYear());
      this.messageSucces.set(`La tournée ${annee} a été créée et activée.`);
    } catch (error) {
      this.erreur.set(
        error instanceof Error ? error.message : 'Impossible de créer la tournée.',
      );
    }
  }

  protected telechargerCsv(): void {
    this.erreur.set(null);
    const filename = this.store.telechargerCsv();
    this.messageSucces.set(`Fichier ${filename} téléchargé.`);
  }

  protected async partagerCsv(): Promise<void> {
    this.erreur.set(null);
    try {
      const resultat = await this.store.partagerCsv();
      this.messageSucces.set(
        resultat === 'shared'
          ? 'Fichier CSV prêt à être partagé.'
          : 'Fichier CSV téléchargé.',
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return;
      }
      this.erreur.set(
        error instanceof Error ? error.message : 'Impossible de partager le fichier CSV.',
      );
    }
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }

    this.erreur.set(null);
    this.messageSucces.set(null);

    try {
      const preview = await this.store.preparerImportCsv(file);
      this.apercuImport.set(preview);
    } catch (error) {
      this.apercuImport.set(null);
      this.erreur.set(
        error instanceof Error ? error.message : 'Le fichier CSV n’a pas pu être lu.',
      );
    }
  }

  protected async confirmerImport(): Promise<void> {
    const preview = this.apercuImport();
    if (!preview) {
      return;
    }

    this.importEnCours.set(true);
    this.erreur.set(null);

    try {
      await this.store.confirmerImportCsv(preview);
      this.apercuImport.set(null);
      this.nouvelleAnnee.set(this.suggestNextYear());
      this.messageSucces.set(
        `Import terminé (${preview.annees.join(', ')}) : données locales mises à jour.`,
      );
    } catch (error) {
      this.erreur.set(
        error instanceof Error ? error.message : 'Erreur lors de l’importation CSV.',
      );
    } finally {
      this.importEnCours.set(false);
    }
  }
}
