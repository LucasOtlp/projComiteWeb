import { CommonModule } from '@angular/common';
import { Component, effect, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { MaisonPassage, StatutMaison } from '../../models/comite.models';
import { STATUTS_MAISONS } from '../../utils/maison-presentation';

@Component({
  selector: 'app-passage-modal',
  imports: [CommonModule, FormsModule],
  template: `
    <div
      class="fixed inset-0 z-[2000] flex items-end justify-center bg-black/45 backdrop-blur-[1px] sm:items-center sm:p-4"
      (click)="fermerSiPossible()"
    >
      <div
        class="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-6"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="'Passage pour ' + maison().numero + ' ' + maison().rue"
        (click)="$event.stopPropagation()"
      >
        <div class="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[#DCE4DF] sm:hidden"></div>

        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-bold tracking-wider text-[#28704F] uppercase">
              Passage de l’année {{ annee() }}
            </p>
            <h2 class="mt-1 text-2xl font-extrabold text-[#1F3028]">
              {{ maison().numero }} {{ maison().rue }}
            </h2>
            @if (maison().dateModification; as dateModif) {
              <p class="mt-1 text-xs text-[#6E7D73]">
                Dernière modif. : {{ dateModif | date: 'dd/MM/yyyy HH:mm' }}
              </p>
            }
          </div>

          <button
            type="button"
            class="rounded-full p-2 text-[#6E7D73] transition hover:bg-[#F5F7F4] hover:text-[#1F3028]"
            aria-label="Fermer la fiche"
            [disabled]="enregistrement()"
            (click)="fermerSiPossible()"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div class="mt-5">
          <p class="text-xs font-semibold tracking-wide text-[#6E7D73] uppercase">Statut</p>
          <div class="mt-2 grid grid-cols-2 gap-2.5">
            @for (option of statuts; track option.value) {
              @let selectionne = statut() === option.value;
              <button
                type="button"
                class="flex items-center gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left text-sm font-semibold transition active:scale-[0.98]"
                [style.borderColor]="selectionne ? option.color : '#E1E7E2'"
                [style.backgroundColor]="selectionne ? option.color + '16' : '#FFFFFF'"
                [style.color]="selectionne ? option.color : '#1F3028'"
                (click)="choisirStatut(option.value)"
              >
                <span
                  class="h-3 w-3 shrink-0 rounded-full"
                  [style.backgroundColor]="option.color"
                ></span>
                <span>{{ option.label }}</span>
              </button>
            }
          </div>
        </div>

        <div class="mt-5">
          <label
            for="montant-passage"
            class="block text-xs font-semibold tracking-wide text-[#6E7D73] uppercase"
          >
            Montant récolté
          </label>
          <div
            class="mt-2 flex items-center rounded-xl border border-[#DCE4DF] bg-[#F9FBF9] px-4 py-2.5 focus-within:border-[#28704F] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#28704F]/15"
          >
            <input
              id="montant-passage"
              type="text"
              inputmode="decimal"
              class="w-full bg-transparent text-xl font-bold text-[#1F3028] outline-none placeholder:text-[#98A69D]"
              placeholder="0"
              [ngModel]="montantSaisi()"
              (ngModelChange)="montantSaisi.set($event)"
            />
            <span class="ml-2 text-lg font-bold text-[#6E7D73]">€</span>
          </div>

          <div class="mt-2.5 flex flex-wrap gap-2">
            @for (montantRapide of montantsRapides; track montantRapide) {
              <button
                type="button"
                class="rounded-full border border-[#DCE4DF] bg-[#F5F7F4] px-3 py-1 text-xs font-bold text-[#1F3028] transition hover:border-[#28704F] hover:text-[#28704F] active:scale-95"
                (click)="appliquerMontantRapide(montantRapide)"
              >
                {{ montantRapide }} €
              </button>
            }
          </div>
        </div>

        @if (erreur()) {
          <p
            role="alert"
            class="mt-4 rounded-xl bg-[#FCE9E7] px-3.5 py-2.5 text-sm font-medium text-[#A3312D]"
          >
            {{ erreur() }}
          </p>
        }

        <div class="mt-6 flex flex-col gap-2.5 sm:flex-row-reverse">
          <button
            type="button"
            class="flex-1 rounded-xl bg-[#28704F] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#215d41] disabled:opacity-60"
            [disabled]="enregistrement()"
            (click)="valider()"
          >
            {{ enregistrement() ? 'Enregistrement…' : 'Enregistrer le passage' }}
          </button>
          <button
            type="button"
            class="rounded-xl border border-[#DCE4DF] bg-white px-5 py-3.5 text-sm font-semibold text-[#1F3028] transition hover:bg-[#F5F7F4] disabled:opacity-60"
            [disabled]="enregistrement()"
            (click)="fermerSiPossible()"
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  `,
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
