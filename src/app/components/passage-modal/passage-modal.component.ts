import { CommonModule } from '@angular/common';
import { Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { MaisonPassage, StatutMaison } from '../../models/comite.models';
import { STATUTS_MAISONS } from '../../utils/maison-presentation';

@Component({
  selector: 'app-passage-modal',
  imports: [CommonModule, FormsModule],
  templateUrl: './passage-modal.component.html',
})
export class PassageModalComponent {
  readonly maison = input.required<MaisonPassage>();
  readonly annee = input.required<number>();

  readonly closeModal = output<void>();
  readonly savePassage = output<{ statut: StatutMaison; montant: number }>();

  protected readonly statuts = STATUTS_MAISONS;
  protected readonly montantsRapides = [0, 5, 10, 20, 50];

  protected readonly statut = signal<StatutMaison>('NonVisitee');
  protected readonly montantSaisi = signal('0');
  protected readonly enregistrement = signal(false);
  protected readonly erreur = signal<string | null>(null);

  constructor() {
    effect(() => {
      const m = this.maison();
      this.statut.set(m.statut);
      this.montantSaisi.set(String(m.montant).replace('.', ','));
      this.erreur.set(null);
      this.enregistrement.set(false);
    });
  }

  protected choisirStatut(nouveauStatut: StatutMaison): void {
    this.statut.set(nouveauStatut);
    if (nouveauStatut !== 'Don') {
      this.montantSaisi.set('0');
    }
  }

  protected appliquerMontantRapide(valeur: number): void {
    this.montantSaisi.set(String(valeur));
    if (valeur > 0 && this.statut() !== 'Don') {
      this.statut.set('Don');
    }
  }

  protected fermerSiPossible(): void {
    if (!this.enregistrement()) {
      this.closeModal.emit();
    }
  }

  protected valider(): void {
    const valeurNormalisee = this.montantSaisi().trim().replace(/\s+/g, '').replace(',', '.');
    const montant = valeurNormalisee === '' ? 0 : Number(valeurNormalisee);

    if (!Number.isFinite(montant) || montant < 0) {
      this.erreur.set('Saisissez un montant valide, supérieur ou égal à 0.');
      return;
    }

    this.erreur.set(null);
    this.enregistrement.set(true);
    this.savePassage.emit({
      statut: this.statut(),
      montant: Math.round(montant * 100) / 100,
    });
  }
}
