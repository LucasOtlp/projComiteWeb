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
  templateUrl: './maison-list.component.html',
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
