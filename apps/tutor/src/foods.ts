/**
 * Starter food catalog (seeded from the owner's pet-store orders). Product names are data, not UI
 * labels, so they are not translated. Codes are stable slugs stored in the data: never rename them.
 *
 * The list is extensible without admin work: foods typed in as "other" are stored with the
 * owner-food system and reappear in the picker (see foodOptions()).
 */
export type FoodType = 'dry' | 'sachet' | 'pate' | 'treat' | 'homemade' | 'other';
export const FOOD_TYPES: FoodType[] = ['dry', 'sachet', 'pate', 'treat', 'homemade', 'other'];

/** Main flavor/protein, used to group preferences ("prefers tuna"). Stable codes; labels live in i18n. */
export type Flavor = 'chicken' | 'beef' | 'fish' | 'tuna' | 'salmon' | 'whitefish' | 'seafood' | 'lamb' | 'chicken-beef' | 'mixed';

export type Food = { code: string; name: string; type: FoodType; brand: string; flavor?: Flavor };

export const FOODS: Food[] = [
  // dry
  { code: 'premier-castrados-frango-adulto', name: 'Premier Gatos Castrados Frango Adulto', type: 'dry', brand: 'Premier', flavor: 'chicken' },
  { code: 'premier-castrados-frango-7', name: 'Premier Gatos Castrados Frango 7+', type: 'dry', brand: 'Premier', flavor: 'chicken' },
  { code: 'whiskas-adultos-frango', name: 'Whiskas Gatos Adultos Frango', type: 'dry', brand: 'Whiskas', flavor: 'chicken' },
  { code: 'whiskas-adultos-peixe-castrado', name: 'Whiskas Gatos Adultos Peixe Castrado', type: 'dry', brand: 'Whiskas', flavor: 'fish' },
  { code: 'whiskas-adultos-salmao', name: 'Whiskas Gatos Adultos Salmão', type: 'dry', brand: 'Whiskas', flavor: 'salmon' },
  { code: 'golden-castrados-salmao', name: 'Golden Gatos Castrados Salmão', type: 'dry', brand: 'Golden', flavor: 'salmon' },
  { code: 'golden-selecao-natural-frango-abobora', name: 'Golden Seleção Natural Castrados Frango com Abóbora e Alecrim', type: 'dry', brand: 'Golden', flavor: 'chicken' },
  { code: 'friskies-frutos-do-mar', name: 'Friskies Frutos do Mar', type: 'dry', brand: 'Friskies', flavor: 'seafood' },
  { code: 'super-premium-cat-castrado-frango', name: 'Super Premium Cat Castrado Adulto Frango', type: 'dry', brand: 'Super Premium Cat', flavor: 'chicken' },
  { code: 'premium-cat-vitalidade', name: 'Premium Cat Vitalidade', type: 'dry', brand: 'Premium Cat' },
  { code: 'origens-castrados-carne', name: 'Origens Gatos Castrados Carne', type: 'dry', brand: 'Origens', flavor: 'beef' },
  { code: 'origens-castrados-frango', name: 'Origens Gatos Castrados Frango', type: 'dry', brand: 'Origens', flavor: 'chicken' },
  { code: 'origens-castrados-salmao', name: 'Origens Gatos Castrados Salmão', type: 'dry', brand: 'Origens', flavor: 'salmon' },
  // sachets
  { code: 'friskies-sache-atum', name: 'Friskies sachê Atum', type: 'sachet', brand: 'Friskies', flavor: 'tuna' },
  { code: 'friskies-sache-peixe-branco', name: 'Friskies sachê Peixe Branco', type: 'sachet', brand: 'Friskies', flavor: 'whitefish' },
  { code: 'friskies-sache-salmao', name: 'Friskies sachê Salmão', type: 'sachet', brand: 'Friskies', flavor: 'salmon' },
  { code: 'friskies-sache-frango', name: 'Friskies sachê Frango', type: 'sachet', brand: 'Friskies', flavor: 'chicken' },
  { code: 'friskies-sache-carne-filhote', name: 'Friskies sachê Carne Filhote', type: 'sachet', brand: 'Friskies', flavor: 'beef' },
  { code: 'whiskas-sache-peixe-jelly', name: 'Whiskas sachê Peixe Jelly', type: 'sachet', brand: 'Whiskas', flavor: 'fish' },
  { code: 'whiskas-sache-carne-jelly', name: 'Whiskas sachê Carne Jelly', type: 'sachet', brand: 'Whiskas', flavor: 'beef' },
  { code: 'whiskas-sache-castrados-peixe', name: 'Whiskas sachê Castrados Peixe', type: 'sachet', brand: 'Whiskas', flavor: 'fish' },
  { code: 'whiskas-sache-atum', name: 'Whiskas sachê Atum', type: 'sachet', brand: 'Whiskas', flavor: 'tuna' },
  { code: 'whiskas-sache-salmao', name: 'Whiskas sachê Salmão', type: 'sachet', brand: 'Whiskas', flavor: 'salmon' },
  { code: 'whiskas-sache-frango', name: 'Whiskas sachê Frango', type: 'sachet', brand: 'Whiskas', flavor: 'chicken' },
  { code: 'catchow-sache-castrados-peixe', name: 'Cat Chow sachê Castrados Peixe', type: 'sachet', brand: 'Cat Chow', flavor: 'fish' },
  { code: 'origens-sache-castrados-frango-carne', name: 'Origens sachê Castrados Frango e Carne', type: 'sachet', brand: 'Origens', flavor: 'chicken-beef' },
  { code: 'origens-sache-castrados-salmao', name: 'Origens sachê Castrados Salmão', type: 'sachet', brand: 'Origens', flavor: 'salmon' },
  { code: 'origens-sache-castrados-carne', name: 'Origens sachê Castrados Carne', type: 'sachet', brand: 'Origens', flavor: 'beef' },
  { code: 'origens-sache-castrados-atum', name: 'Origens sachê Castrados Atum', type: 'sachet', brand: 'Origens', flavor: 'tuna' },
  { code: 'sheba-sache-atum-marinado', name: 'Sheba sachê Atum Marinado', type: 'sachet', brand: 'Sheba', flavor: 'tuna' },
  { code: 'sheba-sache-salmao-ao-molho', name: 'Sheba sachê Salmão ao Molho', type: 'sachet', brand: 'Sheba', flavor: 'salmon' },
  { code: 'granplus-sache-castrados-ovelha', name: 'Gran Plus sachê Castrados Ovelha', type: 'sachet', brand: 'Gran Plus', flavor: 'lamb' },
  { code: 'granplus-sache-castrados-frango', name: 'Gran Plus sachê Castrados Frango', type: 'sachet', brand: 'Gran Plus', flavor: 'chicken' },
  { code: 'granplus-sache-castrados-salmao', name: 'Gran Plus sachê Castrados Salmão', type: 'sachet', brand: 'Gran Plus', flavor: 'salmon' },
  { code: 'golden-sache-frango', name: 'Golden sachê Frango', type: 'sachet', brand: 'Golden', flavor: 'chicken' },
  // pâté / cans
  { code: 'whiskas-pate-carne', name: 'Whiskas patê Carne', type: 'pate', brand: 'Whiskas', flavor: 'beef' },
  { code: 'whiskas-pate-frango', name: 'Whiskas patê Frango', type: 'pate', brand: 'Whiskas', flavor: 'chicken' },
  { code: 'whiskas-pate-atum', name: 'Whiskas patê Atum', type: 'pate', brand: 'Whiskas', flavor: 'tuna' },
  { code: 'whiskas-pate-peixe', name: 'Whiskas patê Peixe', type: 'pate', brand: 'Whiskas', flavor: 'fish' },
  // Brand assumed to be Royal Canin Recovery (the usual canned recovery diet) [verificar]
  { code: 'recovery-lata', name: 'Recovery (lata)', type: 'pate', brand: 'Royal Canin' },
];

export const FLAVORS: Flavor[] = ['chicken', 'beef', 'fish', 'tuna', 'salmon', 'whitefish', 'seafood', 'lamb', 'chicken-beef', 'mixed'];
