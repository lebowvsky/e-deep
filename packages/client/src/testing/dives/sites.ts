// Dive log mocks — the 23 sites (Mediterranean and Brittany), as in the dev seed of the API.
import { toRegionKey } from '../../dives/region';
import type { DiveSiteRef, RegionKey } from '../../dives/types';

/** Every mocked site has a locality and a region. */
export interface MockSite extends DiveSiteRef {
  /** Town or spot, as the API serves it. */
  locality: string;
  place: string;
  region: RegionKey;
  regionName: string;
  /** Usual depth range of the site (m), for the generator. */
  depthRange: [number, number];
}

const site = (
  id: string,
  name: string,
  locality: string,
  regionName: string,
  depthRange: [number, number],
): MockSite => ({
  id,
  name,
  locality,
  place: `${locality} · ${regionName}`,
  region: toRegionKey(regionName),
  regionName,
  depthRange,
});

export const SITES = {
  revellata: site('s01', 'Pointe de la Revellata', 'Calvi', 'Corse', [22, 39]),
  bibliotheque: site('s02', 'La Bibliothèque', 'Calvi', 'Corse', [18, 32]),
  b17: site('s03', 'Épave du B-17', 'Calvi', 'Corse', [24, 28]),
  puntaBianca: site('s04', 'Punta Bianca', 'Calvi', 'Corse', [12, 22]),
  scandola: site('s05', 'Les Aiguilles de Scandola', 'Girolata', 'Corse', [10, 25]),
  moyades: site('s06', 'Les Moyades', 'Riou', 'Marseille', [20, 38]),
  liban: site('s07', 'Épave du Liban', 'Frioul', 'Marseille', [25, 36]),
  chaouen: site('s08', 'Le Chaouen', 'Planier', 'Marseille', [18, 35]),
  imperial: site('s09', 'L’Impérial de Terre', 'Riou', 'Marseille', [20, 39]),
  secCroix: site('s10', 'Sec de la Croix', 'Hyères', 'Var', [18, 34]),
  gabiniere: site('s11', 'La Gabinière', 'Port-Cros', 'Var', [20, 39]),
  donator: site('s12', 'Épave du Donator', 'Porquerolles', 'Var', [30, 39]),
  sarranier: site('s13', 'Sec du Sarranier', 'Porquerolles', 'Var', [15, 32]),
  vaisseau: site('s14', 'Pointe du Vaisseau', 'Port-Cros', 'Var', [12, 28]),
  fourmigue: site('s15', 'La Fourmigue', 'Giens', 'Var', [8, 20]),
  capRoux: site('s16', 'Cap Roux', 'Agay', 'Esterel', [12, 28]),
  lionDeMer: site('s17', 'Le Lion de Mer', 'Saint-Raphaël', 'Esterel', [8, 20]),
  amoco: site('s18', 'Épave de l’Amoco Cadiz', 'Portsall', 'Bretagne', [18, 28]),
  kleber: site('s19', 'Épave du Kléber', 'Morgat', 'Bretagne', [20, 30]),
  pierresNoires: site('s20', 'Les Pierres Noires', 'Le Conquet', 'Bretagne', [12, 25]),
  basseJaune: site('s21', 'La Basse Jaune', 'Glénan', 'Bretagne', [10, 22]),
  toulinguet: site('s22', 'Pointe du Toulinguet', 'Camaret', 'Bretagne', [10, 24]),
  septIles: site('s23', 'Les Sept-Îles', 'Perros-Guirec', 'Bretagne', [8, 20]),
} as const satisfies Record<string, MockSite>;

export type SiteKey = keyof typeof SITES;
