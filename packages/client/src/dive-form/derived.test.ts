import { describe, expect, it } from 'vitest';
import { validValues } from '../testing';
import {
  consumedBarOf,
  divePreview,
  EMPTY_SECTION_SUMMARY,
  sectionStatus,
  sectionSummary,
  surfaceIntervalProposalText,
  teamCount,
} from './derived';
import { emptyDiveFormValues, type DiveFormSection, type DiveFormValues } from './model';

const lucas = { key: 'b1', id: 'b1', firstName: 'Lucas', lastName: 'Bernard', level: 'N3' };

describe('consumedBarOf', () => {
  it('gives start − end when both are entered and consistent', () => {
    expect(consumedBarOf({ startPressureBar: '200', endPressureBar: '60' })).toBe(140);
    expect(consumedBarOf({ startPressureBar: '200', endPressureBar: '' })).toBeNull();
    expect(consumedBarOf({ startPressureBar: '50', endPressureBar: '60' })).toBeNull();
  });
});

describe('sectionStatus', () => {
  it('says complete, partial with the first missing field, or empty', () => {
    expect(sectionStatus('essential', validValues())).toEqual({ status: 'complete' });
    expect(sectionStatus('essential', validValues({ exitTime: '' }))).toEqual({
      status: 'partial',
      missing: 'Sortie',
    });
    expect(sectionStatus('essential', emptyDiveFormValues())).toEqual({ status: 'empty' });
  });

  it('reads « Équipement & gaz » like the mockup (« − Pression fin »)', () => {
    const values = validValues({
      tankVolumeL: '12',
      tankMaterial: 'STEEL',
      startPressureBar: '200',
      suitThicknessMm: '7',
      suitType: 'SEMI_DRY',
      weightKg: '6',
    });
    expect(sectionStatus('equipment', values)).toEqual({
      status: 'partial',
      missing: 'Pression fin',
    });
    // Air alone is the default, not an entry.
    expect(sectionStatus('equipment', emptyDiveFormValues())).toEqual({ status: 'empty' });
    expect(sectionStatus('equipment', validValues({ gas: 'NITROX' }))).toEqual({
      status: 'partial',
      missing: '% O₂',
    });
  });

  it('treats a switch left off as an answer in « Déroulé »', () => {
    expect(sectionStatus('run', emptyDiveFormValues())).toEqual({ status: 'empty' });
    expect(
      sectionStatus(
        'run',
        validValues({ safetyStop: true, safetyStopDurationMin: '3', safetyStopDepthM: '5' }),
      ),
    ).toEqual({ status: 'complete' });
    // Switches alone (D-16, D-17): turned on, they are complete answers.
    expect(sectionStatus('run', validValues({ repetitive: true }))).toEqual({
      status: 'complete',
    });
    expect(sectionStatus('run', validValues({ decompression: true }))).toEqual({
      status: 'complete',
    });
    expect(
      sectionStatus('run', validValues({ safetyStop: true, safetyStopDurationMin: '3' })),
    ).toEqual({ status: 'partial', missing: 'Profondeur du palier' });
  });

  it('counts the dive team complete with one buddy', () => {
    expect(sectionStatus('team', validValues())).toEqual({ status: 'empty' });
    expect(sectionStatus('team', validValues({ team: [lucas] }))).toEqual({ status: 'complete' });
  });
});

describe('sectionSummary', () => {
  it('summarises a folded section like the mockup', () => {
    const values = validValues({
      safetyStop: true,
      safetyStopDurationMin: '3',
      safetyStopDepthM: '5',
      team: [lucas, { ...lucas, key: 'b2', id: 'b2', firstName: 'Thao', lastName: 'Nguyen' }],
      tankVolumeL: '12',
      startPressureBar: '200',
      suitThicknessMm: '7',
      entryType: 'BOAT',
      seaState: 'SLIGHT',
      currentStrength: 'WEAK',
      surfaceTemperatureC: '16',
      bottomTemperatureC: '14',
    });
    expect(sectionSummary('run', values)).toBe('Palier de sécurité 3 min à 5 m');
    expect(sectionSummary('run', validValues({ decompression: true, repetitive: true }))).toBe(
      'Paliers de déco. · Successive',
    );
    expect(sectionSummary('team', values)).toBe('Toi, Lucas Bernard, Thao Nguyen');
    expect(sectionSummary('equipment', values)).toBe('Air · 12 L · 200 bar · 7 mm');
    expect(sectionSummary('conditions', values)).toBe('Bateau · Peu agitée · Faible · 16 → 14 °C');
    expect(sectionSummary('notes', values)).toBe(EMPTY_SECTION_SUMMARY);
    expect(
      sectionSummary('notes', validValues({ notes: 'Belle plongée', species: ['Corb'] })),
    ).toBe('Notes · 1 espèce');
    expect(sectionSummary('equipment', validValues({ gas: 'NITROX', o2Percent: '32' }))).toBe(
      'Nitrox 32',
    );
  });

  it.each<[DiveFormSection, Partial<DiveFormValues>, string]>([
    ['run', { stopsOk: true }, 'Paliers respectés'],
    ['equipment', { tankMaterial: 'STEEL' }, 'Acier'],
    ['equipment', { endPressureBar: '60' }, 'Pression fin 60 bar'],
    ['equipment', { suitType: 'SEMI_DRY' }, 'Semi-étanche'],
    ['equipment', { weightKg: '6' }, 'Lest 6 kg'],
    ['conditions', { timeOfDay: 'NIGHT' }, 'Nuit'],
    ['conditions', { weather: 'CLOUDY', airTemperatureC: '-5' }, 'Nuageux · Air -5 °C'],
    ['conditions', { visibilityM: '15' }, 'Visibilité 15 m'],
    ['conditions', { diveCenter: ' Club de Calvi ' }, 'Club de Calvi'],
  ])('never says %s is empty when it holds %o', (section, changes, summary) => {
    const values = { ...emptyDiveFormValues(), ...changes };
    expect(sectionSummary(section, values)).toBe(summary);
    expect(sectionStatus(section, values).status).not.toBe('empty');
  });

  it('leaves the details out of a summary that already says something', () => {
    const values = validValues({ entryType: 'BOAT', weather: 'CLOUDY', visibilityM: '15' });
    expect(sectionSummary('conditions', values)).toBe('Bateau');
  });

  it('says « Rien pour l’instant » for an untouched section', () => {
    expect(sectionSummary('equipment', emptyDiveFormValues())).toBe('Rien pour l’instant');
  });
});

describe('divePreview', () => {
  it('shows the number, day, time, site, place and the four mini-KPI', () => {
    const preview = divePreview(
      validValues({ bottomTemperatureC: '14' }),
      [
        {
          id: 's01',
          name: 'Pointe de la Revellata',
          place: 'Calvi · Corse',
          diveCount: 12,
        },
      ],
      128,
    );
    expect(preview).toEqual({
      number: 128,
      dateLabel: 'jeu. 09 avr. 2026',
      entryTime: '10:05',
      siteName: 'Pointe de la Revellata',
      place: 'Calvi · Corse',
      depthMaxM: 18,
      durationMin: 44,
      bottomTemperatureC: 14,
      visibilityM: null,
    });
  });

  it('leaves out what is not entered yet', () => {
    const preview = divePreview(emptyDiveFormValues(), [], 1);
    expect(preview.dateLabel).toBeNull();
    expect(preview.siteName).toBeNull();
    expect(preview.place).toBeNull();
  });

  it('says a member who no longer exists', () => {
    const team = [lucas, { ...lucas, key: 'b9', id: 'b9', firstName: '', lastName: '' }];
    expect(sectionSummary('team', validValues({ team }))).toBe('Toi, Lucas Bernard, Introuvable');
  });

  it('counts the diver in the dive team', () => {
    expect(teamCount(validValues({ team: [lucas] }))).toBe(2);
  });
});

describe('surfaceIntervalProposalText', () => {
  it.each([
    [45, '45 min'],
    [59, '59 min'],
    [60, '1 h'],
    [61, '1 h 01'],
    [210, '3 h 30'],
    [719, '11 h 59'],
  ])('says %i min as « %s »', (intervalMin, spoken) => {
    expect(surfaceIntervalProposalText({ intervalMin, previousNumber: 127 })).toBe(
      `Proposé : ${spoken} après la n° 127`,
    );
  });
});
