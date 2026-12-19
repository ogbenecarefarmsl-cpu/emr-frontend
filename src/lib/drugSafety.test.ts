import { describe, expect, it } from 'vitest';
import { allergyMatch, checkInteractions, patientAllergyList } from './drugSafety';

describe('patientAllergyList', () => {
  it('merges free-text and structured allergies without duplicates', () => {
    expect(
      patientAllergyList({ allergies: ['Penicillin', ''], allergyDetails: [{ allergen: 'penicillin' }, { allergen: 'Sulfa drugs' }] }),
    ).toEqual(['Penicillin', 'Sulfa drugs']);
  });
  it('handles missing patient', () => {
    expect(patientAllergyList(null)).toEqual([]);
  });
});

describe('allergyMatch', () => {
  it('matches a drug in the allergen family', () => {
    expect(allergyMatch(['Penicillin'], 'Amoxicillin 500mg capsule')).toBe('Penicillin');
    expect(allergyMatch(['Sulfa drugs'], 'Co-trimoxazole 480mg')).toBe('Sulfa drugs');
  });
  it('does not match unrelated drugs', () => {
    expect(allergyMatch(['Penicillin'], 'Paracetamol 500mg')).toBeUndefined();
  });
});

describe('checkInteractions', () => {
  it('finds interactions when names include strength and brand text', () => {
    expect(checkInteractions(['Warfarin 5mg tablet', 'Aspirin 75mg'])).toContain('Increased bleeding risk — monitor INR closely');
  });
  it('matches drug classes', () => {
    expect(checkInteractions(['Fluoxetine 20mg', 'Tramadol 50mg']).length).toBe(1);
    expect(checkInteractions(['Lisinopril 10mg', 'Potassium chloride']).length).toBe(1);
  });
  it('returns nothing for safe combinations', () => {
    expect(checkInteractions(['Paracetamol 500mg', 'Amoxicillin 500mg'])).toEqual([]);
  });
});
