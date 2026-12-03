import { CommonModule } from '@angular/common';
import { Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { FiltreMaison, MaisonPassage } from '../../models/comite.models';
import { TourneeStoreService } from '../../services/tournee-store.service';
import {
  FILTRES_MAISONS,
  couleurStatut,
  estDejaPasse,
  formatMontant,
  labelStatut,
} from '../../utils/maison-presentation';

@Component({
  selector: 'app-maison-list',
  imports: [CommonModule, FormsModule],
  template: `
    <div class="mx-auto w-full max-w-3xl px-3.5 pt-3.5 pb-6 sm:px-4 sm:pt-4">
      <!-- Carte résumé -->
      <section class="rounded-2xl bg-[#28704F] p-4 text-white shadow-sm sm:p-5">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-[11px] font-bold tracking-wider text-[#D5E9DF] uppercase sm:text-xs">
              Total récolté · {{ store.anneeActive() }}
            </p>
            <p class="mt-1 text-2xl font-extrabold sm:text-3xl">
              {{ formaterMontant(store.stats().totalRecolte) }}
            </p>
          </div>
          <div class="shrink-0 rounded-xl bg-white/15 px-2.5 py-1.5 text-right text-xs font-bold sm:px-3">
            {{ store.stats().nombreDons }} don(s)
          </div>
        </div>

        <div class="mt-3.5 flex items-center gap-3 sm:mt-4">
          <div class="h-2 flex-1 overflow-hidden rounded-full bg-white/25">
            <div
              class="h-full rounded-full bg-white transition-all duration-300"
              [style.width.%]="pourcentageProgression()"
            ></div>
          </div>
          <span class="shrink-0 text-xs font-bold">
            {{ store.stats().maisonsVisitees }}/{{ store.stats().nombreMaisons }} visitées
          </span>
        </div>

        <div class="mt-3 grid grid-cols-3 gap-1.5 text-center text-[11px] font-semibold sm:mt-3.5 sm:gap-2">
          <div class="flex flex-col items-center rounded-lg bg-white/12 px-1.5 py-1.5 sm:px-2">
            <span class="text-[#D5E9DF]">À visiter</span>
            <span class="text-xs font-extrabold text-white">{{ store.stats().nombreNonVisitees }}</span>
          </div>
          <div class="flex flex-col items-center rounded-lg bg-white/12 px-1.5 py-1.5 sm:px-2">
            <span class="text-[#D5E9DF]">Absents</span>
            <span class="text-xs font-extrabold text-white">{{ store.stats().nombreAbsents }}</span>
          </div>
          <div class="flex flex-col items-center rounded-lg bg-white/12 px-1.5 py-1.5 sm:px-2">
            <span class="text-[#D5E9DF]">Pas de don</span>
            <span class="text-xs font-extrabold text-white">{{ store.stats().nombreRefus }}</span>
          </div>
        </div>
      </section>

      <!-- Recherche -->
      <div class="mt-4">
        <div class="relative">
          <input
            type="search"
            aria-label="Rechercher une rue ou un numéro"
            placeholder="Rechercher une rue ou un numéro…"
            class="w-full rounded-xl border border-[#DCE4DF] bg-white py-3 pr-10 pl-4 text-sm text-[#1F3028] outline-none placeholder:text-[#6E7D73] focus:border-[#28704F] focus:ring-2 focus:ring-[#28704F]/15"
            [ngModel]="recherche()"
            (ngModelChange)="recherche.set($event)"
          />
          @if (recherche()) {
            <button
              type="button"
              class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-1 text-[#6E7D73] hover:bg-[#F5F7F4]"
              aria-label="Effacer la recherche"
              (click)="recherche.set('')"
            >
              ✕
            </button>
          }
        </div>

        <!-- Filtres -->
        <div class="mt-3 flex flex-wrap gap-2">
          @for (option of filtres; track option) {
            @let actif = filtre() === option;
            <button
              type="button"
              class="rounded-full border px-3.5 py-1.5 text-xs font-bold transition"
              [class.border-[#28704F]]="actif"
              [class.bg-[#E3F0E8]]="actif"
              [class.text-[#28704F]]="actif"
              [class.border-[#DCE4DF]]="!actif"
              [class.bg-white]="!actif"
              [class.text-[#6E7D73]]="!actif"
              (click)="filtre.set(option)"
            >
              {{ option }} ({{ compteurFiltre(option) }})
            </button>
          }
        </div>
      </div>

      <!-- Liste des maisons -->
      <div class="mt-4 overflow-hidden rounded-2xl border border-[#E3EAE5] bg-white shadow-xs">
        @for (maison of maisonsFiltrees(); track maison.id; let last = $last) {
          <div
            class="flex items-center gap-2 px-3 py-3 transition hover:bg-[#F9FBF9] sm:gap-3 sm:px-3.5 sm:py-3.5"
            [class.border-b]="!last"
            [class.border-[#EDF1EE]]="!last"
          >
            <button
              type="button"
              class="flex min-w-0 flex-1 items-center gap-2.5 text-left sm:gap-3"
              (click)="selectMaison.emit(maison)"
            >
              <div
                class="flex h-10 min-w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF2ED] px-1.5 text-xs font-extrabold text-[#28704F] sm:h-11 sm:min-w-11 sm:text-sm"
              >
                {{ maison.numero }}
              </div>

              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-bold text-[#1F3028]">{{ maison.rue }}</p>
                <div class="mt-1 flex items-center gap-1.5">
                  <span
                    class="h-2 w-2 shrink-0 rounded-full"
                    [style.backgroundColor]="couleur(maison.statut)"
                  ></span>
                  <span class="truncate text-xs font-semibold" [style.color]="couleur(maison.statut)">
                    {{ label(maison.statut) }}
                  </span>
                </div>
              </div>

              <div class="shrink-0 text-right">
                <p class="whitespace-nowrap text-sm font-bold text-[#1F3028]">
                  {{ formaterMontant(maison.montant) }}
                </p>
                <p class="mt-0.5 text-[11px] text-[#6E7D73]">Modifier ›</p>
              </div>
            </button>

            <button
              type="button"
              class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E3EAE5] text-[#28704F] transition hover:bg-[#EAF2ED]"
              title="Voir sur la carte"
              [attr.aria-label]="'Voir ' + maison.numero + ' ' + maison.rue + ' sur la carte'"
              (click)="locateMaison.emit(maison)"
            >
              <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 21s-6-5.686-6-11a6 6 0 1 1 12 0c0 5.314-6 11-6 11Z" />
                <circle cx="12" cy="10" r="2.2" />
              </svg>
            </button>
          </div>
        } @empty {
          <div class="px-6 py-12 text-center">
            <p class="text-sm font-bold text-[#1F3028]">Aucune maison correspondante</p>
            <p class="mt-1 text-xs text-[#6E7D73]">
              Modifiez votre recherche ou changez de filtre.
            </p>
          </div>
        }
      </div>
    </div>
  `,
})
export class MaisonListComponent {
  protected readonly store = inject(TourneeStoreService);

  readonly selectMaison = output<MaisonPassage>();
  readonly locateMaison = output<MaisonPassage>();

  protected readonly filtres = FILTRES_MAISONS;
  protected readonly recherche = signal('');
  protected readonly filtre = signal<FiltreMaison>('Toutes');

  protected readonly pourcentageProgression = computed(() => {
    const { maisonsVisitees, nombreMaisons } = this.store.stats();
    return nombreMaisons > 0 ? Math.round((maisonsVisitees / nombreMaisons) * 100) : 0;
  });

  protected readonly maisonsFiltrees = computed(() => {
    const texte = this.recherche().trim().toLocaleLowerCase('fr-FR');
    const filtreActif = this.filtre();

    return this.store.maisonsPassages().filter((maison) => {
      const correspondTexte =
        !texte ||
        `${maison.numero} ${maison.rue}`.toLocaleLowerCase('fr-FR').includes(texte);
      const dejaPasse = estDejaPasse(maison.statut);
      const correspondFiltre =
        filtreActif === 'Toutes' ||
        (filtreActif === 'À visiter' && !dejaPasse) ||
        (filtreActif === 'Déjà passées' && dejaPasse);

      return correspondTexte && correspondFiltre;
    });
  });

  protected compteurFiltre(option: FiltreMaison): number {
    const stats = this.store.stats();
    if (option === 'Toutes') {
      return stats.nombreMaisons;
    }
    if (option === 'À visiter') {
      return stats.nombreNonVisitees;
    }
    return stats.maisonsVisitees;
  }

  protected formaterMontant = formatMontant;
  protected couleur = couleurStatut;
  protected label = labelStatut;
}
