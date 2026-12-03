import { CommonModule } from '@angular/common';
import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CsvImportPreview } from '../../models/comite.models';
import { TourneeStoreService } from '../../services/tournee-store.service';
import { formatMontant } from '../../utils/maison-presentation';

@Component({
  selector: 'app-tournees-csv-modal',
  imports: [CommonModule, FormsModule],
  template: `
    <div
      class="fixed inset-0 z-[2000] flex items-end justify-center bg-black/45 backdrop-blur-[1px] sm:items-center sm:p-4"
      (click)="closeModal.emit()"
    >
      <div
        class="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white px-5 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-label="Gestion des tournées et CSV"
        (click)="$event.stopPropagation()"
      >
        <div class="mx-auto mb-3 h-1.5 w-11 rounded-full bg-[#DCE4DF] sm:hidden"></div>

        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-xs font-bold tracking-wider text-[#28704F] uppercase">
              Données locales · Susmiou
            </p>
            <h2 class="mt-1 text-xl font-extrabold text-[#1F3028]">
              Tournées & échange CSV
            </h2>
          </div>

          <button
            type="button"
            class="rounded-full p-2 text-[#6E7D73] transition hover:bg-[#F5F7F4] hover:text-[#1F3028]"
            aria-label="Fermer"
            (click)="closeModal.emit()"
          >
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        @if (messageSucces()) {
          <div
            class="mt-4 rounded-xl border border-[#237653]/25 bg-[#E7F4ED] px-3.5 py-2.5 text-sm font-medium text-[#1D6044]"
          >
            {{ messageSucces() }}
          </div>
        }

        @if (erreur()) {
          <div
            role="alert"
            class="mt-4 rounded-xl border border-[#B54745]/25 bg-[#FCE9E7] px-3.5 py-2.5 text-sm font-medium text-[#A3312D]"
          >
            {{ erreur() }}
          </div>
        }

        <!-- Section 1 : Années & Nouvelle tournée -->
        <section class="mt-5 rounded-2xl border border-[#E3EAE5] bg-[#F9FBF9] p-4">
          <h3 class="text-sm font-bold text-[#1F3028]">Années de tournée</h3>
          <p class="mt-0.5 text-xs text-[#6E7D73]">
            Sélectionnez une année à consulter ou créez une nouvelle tournée.
          </p>

          <div class="mt-3 flex flex-wrap gap-2">
            @for (tournee of store.tournees(); track tournee.annee) {
              @let active = tournee.annee === store.anneeActive();
              <button
                type="button"
                class="rounded-xl border px-3.5 py-2 text-sm font-bold transition"
                [class.border-[#28704F]]="active"
                [class.bg-[#28704F]]="active"
                [class.text-white]="active"
                [class.border-[#DCE4DF]]="!active"
                [class.bg-white]="!active"
                [class.text-[#1F3028]]="!active"
                (click)="selectionnerAnnee(tournee.annee)"
              >
                {{ tournee.annee }}
              </button>
            }
          </div>

          <div class="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="number"
              min="1900"
              max="9999"
              step="1"
              aria-label="Année de la nouvelle tournée"
              class="w-full rounded-xl border border-[#DCE4DF] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1F3028] outline-none focus:border-[#28704F] sm:w-36"
              [ngModel]="nouvelleAnnee()"
              (ngModelChange)="nouvelleAnnee.set(+$event)"
            />
            <button
              type="button"
              class="flex-1 rounded-xl bg-[#28704F] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#215d41]"
              (click)="creerNouvelleTournee()"
            >
              + Créer la tournée {{ nouvelleAnnee() || '' }}
            </button>
          </div>
        </section>

        <!-- Section 2 : Export & Partage CSV -->
        <section class="mt-4 rounded-2xl border border-[#E3EAE5] bg-[#F9FBF9] p-4">
          <h3 class="text-sm font-bold text-[#1F3028]">Exporter / Envoyer les données</h3>
          <p class="mt-0.5 text-xs text-[#6E7D73]">
            Le fichier CSV inclut toutes les années ({{ listeAnneesTexte() }}) sans coordonnées GPS.
          </p>

          <div class="mt-3 flex flex-col gap-2 sm:flex-row">
            @if (peutPartager()) {
              <button
                type="button"
                class="flex-1 rounded-xl bg-[#28704F] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#215d41]"
                (click)="partagerCsv()"
              >
                Partager le CSV
              </button>
            }
            <button
              type="button"
              class="flex-1 rounded-xl border border-[#28704F] bg-white px-4 py-2.5 text-sm font-bold text-[#28704F] transition hover:bg-[#EBF4EF]"
              (click)="telechargerCsv()"
            >
              Télécharger le CSV
            </button>
          </div>
        </section>

        <!-- Section 3 : Import CSV avec confirmation -->
        <section class="mt-4 rounded-2xl border border-[#E3EAE5] bg-[#F9FBF9] p-4">
          <h3 class="text-sm font-bold text-[#1F3028]">Importer un CSV reçu</h3>
          <p class="mt-0.5 text-xs text-[#6E7D73]">
            Mettez à jour l’application à partir d’un fichier CSV exporté depuis un autre appareil.
          </p>

          @if (!apercuImport()) {
            <label
              class="mt-3 flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-[#B7C8BE] bg-white px-4 py-4 text-center text-sm font-semibold text-[#28704F] transition hover:border-[#28704F] hover:bg-[#F3F8F5]"
            >
              <span>Choisir un fichier .csv</span>
              <input
                type="file"
                accept=".csv,text/csv"
                class="sr-only"
                (change)="onFileSelected($event)"
              />
            </label>
          } @else {
            @let apercu = apercuImport()!;
            <div class="mt-3 rounded-xl border border-[#E5B869] bg-[#FFF8EA] p-3.5 text-sm">
              <p class="font-bold text-[#7C4B0C]">
                Confirmer le remplacement des données locales ?
              </p>
              <p class="mt-1 text-xs text-[#7C4B0C]">
                Fichier : <strong>{{ apercu.nomFichier }}</strong> · {{ apercu.totalLignes }} lignes lues
              </p>

              <ul class="mt-2.5 space-y-1 text-xs text-[#1F3028]">
                @for (item of apercu.resumeParAnnee; track item.annee) {
                  <li class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-white/80 px-2.5 py-1.5">
                    <span class="font-bold">Année {{ item.annee }}</span>
                    <span>
                      {{ item.visites }} visitées · {{ item.dons }} dons ·
                      <strong>{{ formaterMontant(item.totalMontant) }}</strong>
                    </span>
                  </li>
                }
              </ul>

              @if (apercu.lignesIgnorees > 0) {
                <p class="mt-2 text-xs text-[#8E5B13]">
                  {{ apercu.lignesIgnorees }} ligne(s) ne correspondent à aucune maison de Susmiou et seront ignorées.
                </p>
              }

              <p class="mt-2.5 text-xs font-semibold text-[#A3312D]">
                Attention : toutes les tournées et passages enregistrés actuellement sur cet appareil seront écrasés.
              </p>

              <div class="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  class="flex-1 rounded-xl bg-[#B54745] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#993937] disabled:opacity-60"
                  [disabled]="importEnCours()"
                  (click)="confirmerImport()"
                >
                  {{ importEnCours() ? 'Importation…' : 'Confirmer et remplacer' }}
                </button>
                <button
                  type="button"
                  class="rounded-xl border border-[#DCE4DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#1F3028] transition hover:bg-[#F5F7F4]"
                  [disabled]="importEnCours()"
                  (click)="apercuImport.set(null)"
                >
                  Annuler
                </button>
              </div>
            </div>
          }
        </section>
      </div>
    </div>
  `,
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
