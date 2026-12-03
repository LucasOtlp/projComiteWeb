import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { TourneeStoreService } from './services/tournee-store.service';

describe('App', () => {
  const mockStore = {
    chargement: signal(false),
    erreur: signal<string | null>(null),
    maisons: signal([]),
    bounds: signal(null),
    tournees: signal([{ annee: 2026, dateCreation: '2026-01-01T00:00:00.000Z' }]),
    anneeActive: signal(2026),
    maisonsPassages: signal([]),
    batimentsAssocies: signal({ batiments: [], maisonsAssociees: new Set<string>() }),
    modificationsBatiments: signal(false),
    stats: signal({
      totalRecolte: 0,
      maisonsVisitees: 0,
      nombreMaisons: 0,
      nombreDons: 0,
      nombreAbsents: 0,
      nombreRefus: 0,
      nombreNonVisitees: 0,
    }),
    init: async () => {},
    charger: async () => {},
    changerAnnee: async () => {},
    enregistrerPassage: async () => {},
    canShareFile: () => false,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [{ provide: TourneeStoreService, useValue: mockStore }],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render title Comité Susmiou', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Comité Susmiou');
  });
});
