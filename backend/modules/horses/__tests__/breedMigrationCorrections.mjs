/**
 * The reviewed list of breed insert migrations that a later migration corrects.
 *
 * Used by breedMigrationSeedParity.test.mjs (static: a breed's insert migration must equal its seed
 * unless a listed migration corrects it, and a later migration may name an inserted breed only if it
 * is listed here) and breedMigrationReplay.integration.test.mjs (replays each correction).
 *
 * Keys are correcting migration directories under packages/database/prisma/migrations; values are
 * the breeds, with an insert migration earlier than the key, that the migration rewrites. Add an
 * entry here, reviewed, when a new migration corrects an already-applied breed insert; a migration
 * that only mentions an inserted breed fails the static test until it is listed, and listing it
 * makes the replay test prove the migration turns the insert row into the seed.
 */
export const correctingMigrations = {
  '20261214100000_bay_breeds_carry_seal_brown': [
    'Guizhou Pony',
    'Guoxia',
    'Lijiang Pony',
    'Mongolian Horse',
    'Shandan Horse',
    'Ujumqin Horse',
    'Tibetan Pony',
    'Yushu Horse',
    'Charentais',
    'Highland pony',
    'Anadolu Pony',
    'Hucul pony',
    'Dosanko',
    'Dales Pony',
    'Dartmoor pony',
    'Cheval du Morvan',
    'Anglo-Norman horse',
    'Landais pony',
    'Indonesian Racing Horse',
    'Java Pony',
    'Cuban Paso',
    'Argentine Polo Pony',
    'Angevin horse',
    'American Miniature Horse',
    'Altwürttemberger',
    'Karacabey horse',
    'Danish Sport Pony',
    'Cuban Trotter',
    'American Shetland Pony',
    'Lac La Croix Pony',
    'Corlay horse',
    'Amourski',
    'Dutch Miniature',
    'Connemara pony',
    'Abaco Barb',
    'Haguard horse',
    'Chincoteague pony',
    'AraAppaloosa',
    'Dülmener',
    'Deliboz',
    'American Walking Pony',
    'Kerry Bog Pony',
    'Coffin Bay pony',
    'Colonial Spanish horse',
    'Indian half-bred',
  ],
  '20261214120000_arabo_friesian_marking_correction': ['Arabo-Friesian'],
  '20261214260000_abaco_barb_chestnut_red_roan': ['Abaco Barb'],
  '20261218110000_abaco_barb_drop_sabino_stand_in': ['Abaco Barb'],
  '20261214190000_old_english_black_misaki_seal_brown': ['Old English Black', 'Misaki horse'],
  '20261216160000_connemara_double_cream_founders': ['Connemara pony'],
  '20261216210000_baixadeiro_black_founders': ['Baixadeiro'],
  '20261217020000_australian_riding_pony_double_cream_founders': ['Australian Riding Pony'],
  '20261217140000_baixadeiro_black_rate_study_share': ['Baixadeiro'],
  '20261217430000_chincoteague_pony_splash_white_1': ['Chincoteague pony'],
  '20261217330000_american_miniature_horse_w13_carriers': ['American Miniature Horse'],
  '20261217490000_deliboz_gaited_pace': ['Deliboz'],
  '20261221830000_deliboz_colors_correction': ['Deliboz'],
  '20261222370000_guoxia_dun_step': ['Guoxia'],
  '20261222480000_lac_la_croix_colors': ['Lac La Croix Pony'],
  '20261222670000_stale_appearance_tendency_means': [
    'American Shetland Pony',
    'American Walking Pony',
    'Camargue horse',
    'Neapolitan horse',
  ],
  '20261217530000_pindos_pony_gaited_amble': ['Pindos Pony'],
  '20261217510000_mazury_horse_five_point_chestnut_step': ['Mazury horse'],
  '20261217690000_basuto_pony_markings_step': ['Basuto Pony'],
  '20261217770000_cavallo_romano_maremma_laziale_markings_step': [
    'Cavallo Romano della Maremma Laziale',
  ],
  '20261220110000_dales_pony_white_markings_step': ['Dales Pony'],
  '20261221230000_fell_pony_markings': ['Fell pony'],
  '20261217810000_argentine_polo_pony_rare_roan': ['Argentine Polo Pony'],
  '20261217920000_camargue_horse_chestnut_base_step': ['Camargue horse'],
  '20261218040000_camargue_horse_hidden_bay_base': ['Camargue horse'],
  '20261217990000_indonesian_racing_horse_grey_step': ['Indonesian Racing Horse'],
  '20261218050000_belarusian_harness_horse_rare_golden': ['Belarusian Harness Horse'],
  '20261218070000_cauchois_horse_blue_roan': ['Cauchois horse'],
  '20261218080000_sandalwood_pony_drop_dominant_white': ['Sandalwood Pony'],
  '20261218090000_petiso_argentino_hold_overo': ['Petiso Argentino'],
  '20261218170000_timor_pony_drop_tobiano_stand_in': ['Timor Pony'],
  '20261222440000_yushu_no_tobiano': ['Yushu Horse'],
  '20261218100000_lundy_pony_drop_dun_allele': ['Lundy Pony'],
  '20261221235000_breed_default_disciplines': [
    'Abaco Barb',
    'Altwürttemberger',
    'Anadolu Pony',
    'Australian Pony',
    'Baixadeiro',
    'Barraquand horse',
    'Basuto Pony',
    'Batak pony',
    'Belarusian Harness Horse',
    'Bhimthadi',
    'Bhirum Pony',
    'British Spotted Pony',
    'Canadian Sport Horse',
    'Cauchois horse',
    'Charentais',
    'Cheval du Morvan',
    'Coffin Bay pony',
    'Colonial Spanish horse',
    'Danish Sport Pony',
    'Dombes half-breed',
    'Dosanko',
    'Dülmener',
    'Esperia Pony',
    'Faroe pony',
    'Galician horse',
    'Galloway pony',
    'Garrano',
    'Garron',
    'Gayoe',
    'German Classic Pony',
    'Guizhou Pony',
    'Hucul pony',
    'Karacabey horse',
    'Lac La Croix Pony',
    'Landais pony',
    'Lavradeiro',
    'Lijiang Pony',
    'Limousin horse',
    'Lundy Pony',
    'Marajoara',
    'Misaki horse',
    'Miyako horse',
    'Monchino',
    'Moravian Warmblood',
    'Namaqua Pony',
    'Navarrin horse',
    'New Forest pony',
    'Nisean horse',
    'North American Sportpony',
    'North Swedish Horse',
    'Pantaneiro',
    'Pirinenc Català',
    'Polish Coldblood',
    'Poney du Logone',
    'Pozan',
    'Puruca',
    'Pónei da Terceira',
    'Quarter Pony',
    'Sable Island horse',
    'Skyros Pony',
    'Spanish Norman',
    'Strelets Arab',
    'Sudanese Country-Bred',
    'Sumbawa Pony',
    'Tibetan Pony',
    'Timor Pony',
    'Trait du Maine',
    'Tswana',
    'Turkoman horse',
    'Venezuelan Criollo horse',
    'Western Sudan Pony',
    'Yorkshire Coach Horse',
    'Yushu Horse',
  ],
  '20261221240000_galician_markings': ['Galician horse'],
  '20261221330000_barraquand_markings': ['Barraquand horse'],
  '20261221250000_garrano_markings': ['Garrano'],
  '20261221340000_miyako_horse_colors': ['Miyako horse'],
  '20261221350000_dosanko_colors_markings': ['Dosanko'],
  '20261221360000_neapolitan_horse_colors': ['Neapolitan horse'],
  '20261221380000_german_classic_pony_colors': ['German Classic Pony'],
  '20261221430000_shandan_horse_markings': ['Shandan Horse'],
  '20261221640000_highland_pony_white_markings_step': ['Highland pony'],
  '20261221650000_dartmoor_pony_white_markings_step': ['Dartmoor pony'],
  '20261221840000_old_english_black_markings_correction': ['Old English Black'],
  '20261221970000_newfoundland_pony_no_dominant_white': ['Newfoundland pony'],
  '20261222050000_dulmener_markings_correction': ['Dülmener'],
  '20261222060000_mezen_horse_markings_correction': ['Mezen horse'],
  '20261222070000_north_swedish_horse_colors_correction': ['North Swedish Horse'],
  '20261222100000_australian_pony_double_cream_founders': ['Australian Pony'],
  '20261222270000_orlov_rostopchin_hidden_chestnut': ['Orlov-Rostopchin'],
  '20261222310000_hucul_pony_white_markings_step': ['Hucul pony'],
  '20261221820000_coat_shade_names_28_colors': [
    'Abaco Barb',
    'American Miniature Horse',
    'American Shetland Pony',
    'American Walking Pony',
    'Australian Pony',
    'Baixadeiro',
    'Belarusian Harness Horse',
    'Bidet horse',
    'Campeiro',
    'Cauchois horse',
    'Colonial Spanish horse',
    'Connemara pony',
    'Dutch Miniature',
    'New Forest pony',
    'Polish Half-bred',
    'Pónei da Terceira',
    'Puruca',
    'Quarter Pony',
    'Sandalwood Pony',
    'Shetland pony',
    'Sumbawa Pony',
    'Timor Pony',
    'Turkoman horse',
  ],
  '20261222720000_venezuelan_criollo_horse_cream_rabicano': ['Venezuelan Criollo horse'],
  // Names its breeds only to give their horses pictures; it changes no breed.
  '20261222790000_finished_breed_portraits': ['Abaco Barb'],
  '20261222860000_hackney_wild_bay_no_sealskin': ['Hackney Pony'],
  '20261222880000_every_carrier_every_shade': [
    'Altwürttemberger',
    'American Miniature Horse',
    'American Shetland Pony',
    'American Walking Pony',
    'Amourski',
    'Anadolu Pony',
    'Angevin horse',
    'Anglo-Norman horse',
    'AraAppaloosa',
    'Argentine Polo Pony',
    'Australian Pony',
    'Australian Riding Pony',
    'Baixadeiro',
    'Bali Pony',
    'Barraquand horse',
    'Basuto Pony',
    'Batak pony',
    'Belarusian Harness Horse',
    'Belgian Riding Pony',
    'Bhimthadi',
    'Bhirum Pony',
    'Bidet horse',
    'British Spotted Pony',
    'Calabrese horse',
    'Camargue horse',
    'Camarillo White Horse',
    'Campeiro',
    'Campolina',
    'Canadian Rustic Pony',
    'Canadian Sport Horse',
    'Canadian Warmblood',
    'Cauchois horse',
    'Cavallo Romano della Maremma Laziale',
    'Charentais',
    'Charolais horse',
    'Cheval Lorrain',
    'Cheval du Morvan',
    'Chincoteague pony',
    'Coffin Bay pony',
    'Colonial Spanish horse',
    'Connemara pony',
    'Corlay horse',
    'Croatian Warmblood',
    'Cuban Paso',
    'Cuban Trotter',
    'Dales Pony',
    'Danish Sport Pony',
    'Dartmoor pony',
    'Deliboz',
    'Dombes half-breed',
    'Dosanko',
    'Dutch Miniature',
    'Dülmener',
    'Eriskay Pony',
    'Faroe pony',
    'Fell pony',
    'French Chaser',
    'French Saddle Pony',
    'Friesian Sporthorse',
    'Galician horse',
    'Galloway pony',
    'Garrano',
    'Garron',
    'Gayoe',
    'German Classic Pony',
    'German Riding Pony',
    'German Trotter',
    'Gotland Russ',
    'Guizhou Pony',
    'Guoxia',
    'Gypsy horse',
    'Haguard horse',
    'Highland pony',
    'Hucul pony',
    'Indian half-bred',
    'Indonesian Racing Horse',
    'Irish Hobby',
    'Java Pony',
    'Karacabey horse',
    'Karelian pony',
    'Kerry Bog Pony',
    'Lac La Croix Pony',
    'Landais pony',
    'Lavradeiro',
    'Lijiang Pony',
    'Limousin horse',
    'Lombok horse',
    'Lundy Pony',
    'Manipuri pony',
    'Marajoara',
    'Mazury horse',
    'Merlerault',
    'Mezen horse',
    'Misaki horse',
    'Miyako horse',
    'Monchino',
    'Mongolian Horse',
    'Moravian Warmblood',
    'Namaqua Pony',
    'Narragansett Pacer',
    'Narym Pony',
    'Navarrin horse',
    'Neapolitan horse',
    'New Forest pony',
    'Newfoundland pony',
    'Nisean horse',
    'North American Sportpony',
    'North Swedish Horse',
    'Old English Black',
    'Orlov-Rostopchin',
    'Pantaneiro',
    'Peneia Pony',
    'Petiso Argentino',
    'Pindos Pony',
    'Piquira',
    'Pirinenc Català',
    'Polish Coldblood',
    'Polish Half-bred',
    'Poney du Logone',
    'Pozan',
    'Puruca',
    'Pónei da Terceira',
    'Quarter Pony',
    'Sable Island horse',
    'Sandalwood Pony',
    'Shandan Horse',
    'Shetland pony',
    'Skyros Pony',
    'Spanish Norman',
    'Spanish Sport Horse',
    'Strelets Arab',
    'Sudanese Country-Bred',
    'Sumbawa Pony',
    'Tibetan Pony',
    'Timor Pony',
    'Tswana',
    'Turkoman horse',
    'Ujumqin Horse',
    'Venezuelan Criollo horse',
    'Welara',
    'Western Sudan Pony',
    'Yorkshire Coach Horse',
    'Yushu Horse',
  ],
  '20261222890000_abaco_barb_every_shade': ['Abaco Barb'],
  // Breed color batch 1. Its other three breeds came with the base seed load, so no migration inserts them.
  '20261222900000_breed_color_batch_1': ['Hackney Pony', 'Shetland pony', 'Skyros Pony'],
  // Names its breeds only to move their horses to the one picture of their color (Equoria-6877c).
  '20261223110000_one_picture_per_coat_color': ['Abaco Barb', 'Hackney Pony'],
  // Takes Sealskin out of the Seal Buckskin table (Equoria-jrqpy, owner rulings 2026-12-23).
  '20261223120000_sealskin_is_seal_buckskin': [
    'American Miniature Horse',
    'American Shetland Pony',
    'American Walking Pony',
    'Australian Pony',
    'Australian Riding Pony',
    'Baixadeiro',
    'Belarusian Harness Horse',
    'Belgian Riding Pony',
    'Bhirum Pony',
    'Bidet horse',
    'Campeiro',
    'Canadian Rustic Pony',
    'Canadian Sport Horse',
    'Chincoteague pony',
    'Colonial Spanish horse',
    'Connemara pony',
    'Cuban Paso',
    'Danish Sport Pony',
    'Dosanko',
    'Dutch Miniature',
    'French Saddle Pony',
    'German Classic Pony',
    'German Riding Pony',
    'Gotland Russ',
    'Gypsy horse',
    'Lavradeiro',
    'Marajoara',
    'Mezen horse',
    'Mongolian Horse',
    'New Forest pony',
    'North American Sportpony',
    'North Swedish Horse',
    'Pantaneiro',
    'Petiso Argentino',
    'Piquira',
    'Polish Half-bred',
    'Puruca',
    'Pónei da Terceira',
    'Quarter Pony',
    'Sandalwood Pony',
    'Shetland pony',
    'Spanish Sport Horse',
    'Timor Pony',
    'Turkoman horse',
    'Venezuelan Criollo horse',
    'Welara',
    'Yushu Horse',
  ],
  // Breed color batch 8. Its other two breeds came with the base seed load, so no migration inserts them.
  '20261223130000_breed_color_batch_8': ['Shetland pony', 'Gypsy horse'],
  // Renames the three Varnish Roan shades (Equoria-2x8b5, owner rulings Q-DESK-1080 and Q-DESK-1105 B).
  '20261223200000_varnish_roan_shade_names': [
    'American Miniature Horse',
    'AraAppaloosa',
    'British Spotted Pony',
    'Colonial Spanish horse',
    'Dutch Miniature',
    'German Classic Pony',
    'Gotland Russ',
    'Polish Half-bred',
  ],
  // Hair starting values (Equoria-8xxnf.16.1). Its other breeds came with the base seed load, so no migration inserts them.
  '20261223210000_breed_hair_starting_values': ['Dales Pony', 'Gypsy horse', 'Shetland pony'],
  '20261226208000_friesian_arabo_friesian_rabicano_out': ['Arabo-Friesian'],
  // Leg feather starting values (Equoria-8xxnf.16.2). Its other ten breeds came with the base seed load.
  '20261226209000_breed_feather_starting_values': [
    'Dales Pony',
    'Fell pony',
    'Shetland pony',
    'Newfoundland pony',
    'Barraquand horse',
    'Highland pony',
  ],
  '20261228140000_breed_white_patterns_part_one': [
    'American Miniature Horse',
    'Chincoteague pony',
    'Connemara pony',
    'Gypsy horse',
  ],
  // Names its breeds only to give their horses pictures (Equoria-gfhcu); it changes no breed.
  '20261228200000_ten_more_breed_pictures': ['Altwürttemberger', 'American Miniature Horse'],
  '20261228210000_ruled_breed_genes_are_complete': [
    'American Miniature Horse',
    'Chincoteague pony',
    'Connemara pony',
    'Gypsy horse',
  ],
  // Its other four breeds came with the base seed load, so no migration inserts them (Equoria-bbxnj).
  '20261229120000_breed_white_patterns_part_three': ['American Miniature Horse', 'Gypsy horse'],
  // Its other breed, the American Cream Draft, came with the base seed load (Equoria-ivxf3, Equoria-qjrqr).
  '20261230130000_foal_and_store_colors': ['American Miniature Horse'],
  // Its other 23 breeds came with the base seed load (Equoria-dklvd.1, Equoria-dklvd.3).
  '20261231100000_double_creams_part_one': [
    'Belarusian Harness Horse',
    'Bhirum Pony',
    'Bidet horse',
    'Canadian Sport Horse',
    'Dosanko',
  ],
  // Its other 20 breeds came with the base seed load.
  '20261231110000_double_creams_part_two': [
    'Mezen horse',
    'New Forest pony',
    'North Swedish Horse',
    'Pónei da Terceira',
    'Spanish Sport Horse',
    'Timor Pony',
    'Venezuelan Criollo horse',
    'Yushu Horse',
  ],
  '20261231170000_rare_base_colors': [
    'Angevin horse',
    'Camarillo White Horse',
    'Orlov-Rostopchin',
    'Skyros Pony',
  ],
  // Its other 18 breeds came with the base seed load.
  '20261231180000_double_creams_part_three': [
    'American Shetland Pony',
    'Baixadeiro',
    'Belgian Riding Pony',
    'Campeiro',
    'Canadian Rustic Pony',
    'Cuban Paso',
    'Danish Sport Pony',
    'French Saddle Pony',
    'German Riding Pony',
    'Gotland Russ',
    'Lavradeiro',
    'Marajoara',
    'Mongolian Horse',
    'North American Sportpony',
    'Pantaneiro',
    'Petiso Argentino',
    'Piquira',
    'Puruca',
    'Quarter Pony',
    'Turkoman horse',
  ],
  // Its other breed, the Welsh Cob Section D, came with the base seed load (Equoria-fyw3w, Equoria-iv7um).
  '20270103150000_welara_and_welsh_cob_colors': ['Welara'],
  // Its other 12 breeds came with the base seed load.
  '20270103180000_double_pearls_and_leopards': [
    'Colonial Spanish horse',
    'Dutch Miniature',
    'German Classic Pony',
    'Polish Half-bred',
  ],
  // Its other 14 breeds came with the base seed load.
  '20270103190000_double_w20': [
    'American Miniature Horse',
    'Chincoteague pony',
    'Connemara pony',
    'Gypsy horse',
  ],
  // Its other 18 breeds came with the base seed load.
  '20270103195000_double_w20_in_the_other_breeds': ['Shetland pony'],
  '20270103195200_rare_chestnut_and_black': ['Yorkshire Coach Horse'],
  '20270103220100_gypsy_pearl_and_champagne': ['Gypsy horse'],
};

/**
 * Breeds an owner ruling took out of the game: breed name -> the migration directory that deletes
 * its row. Their insert migrations stay in history (applied migrations are never edited), but the
 * seed file is gone, so the seed-parity and replay suites skip them and check the removal instead.
 * Add an entry here when a breed is removed (see the removal checks in
 * breedMigrationSeedParity.test.mjs).
 *   Part-Arabian: Q-DESK-943, 2026-12-18, Equoria-gf764.
 *   Oberlander Horse: Q-DESK-945 C, 2026-12-18, Equoria-ibzte.
 */
export const removedBreeds = {
  'Part-Arabian': '20261221870000_remove_part_arabian_breed',
  'Oberlander Horse': '20261221890000_remove_oberlander_horse_breed',
};

/** Breed name -> its correcting migration directories, oldest first (the order they run in). */
export function correctionsByBreed() {
  const byBreed = new Map();
  for (const dir of Object.keys(correctingMigrations).sort()) {
    for (const name of correctingMigrations[dir]) {
      byBreed.set(name, [...(byBreed.get(name) ?? []), dir]);
    }
  }
  return byBreed;
}

/** Every INSERT INTO "breeds" ... VALUES ('<name>', '<default trait>', '<json>') in one migration's SQL. */
export function breedInsertsIn(sql) {
  const found = [];
  const pattern =
    /INSERT INTO "breeds"[^]*?VALUES\s*\(\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'\s*,\s*'((?:[^']|'')*)'/g;
  let match;
  while ((match = pattern.exec(sql)) !== null) {
    found.push({
      name: match[1].replace(/''/g, "'"),
      defaultTrait: match[2].replace(/''/g, "'"),
      profileText: match[3].replace(/''/g, "'"),
    });
  }
  return found;
}

const withoutComments = sql => sql.replace(/^\s*--.*$/gm, '');

/** How many INSERTs into the breeds table one migration holds, however they are written; breedInsertsIn must read them all. */
export function breedInsertCount(sql) {
  const pattern = /\bINSERT\s+INTO\s+(?:ONLY\s+)?(?:"?public"?\s*\.\s*)?(?:"breeds"|breeds\b)/gi;
  return [...withoutComments(sql).matchAll(pattern)].length;
}

/**
 * The breeds a new database holds when migration `dir` runs: every breed an earlier migration ({ dir, sql }) inserts, except
 * one that an earlier migration took out again. Sorted.
 */
export function breedsAddedBefore(migrations, dir) {
  return migrations
    .filter(migration => migration.dir < dir)
    .flatMap(migration => breedInsertsIn(migration.sql).map(({ name }) => name))
    .filter(name => !(removedBreeds[name] < dir))
    .sort();
}

/**
 * The list of those breeds that a migration carries to tell a new database from one that the seed load has begun to fill
 * (Equoria-0nmvf), or null when it carries none.
 */
export function addedByMigrationsListIn(sql) {
  const match = sql.match(/"addedByMigrations"\s+CONSTANT\s+jsonb\s*:=\s*'((?:[^']|'')*)'/);
  return match ? JSON.parse(match[1].replace(/''/g, "'")) : null;
}

export function sortKeys(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map(key => [key, sortKeys(value[key])]),
    );
  }
  return value;
}

/** True when the migration's SQL names the breed as a quoted literal. */
export function sqlNamesBreed(sql, name) {
  return sql.includes(`'${name.replace(/'/g, "''")}'`);
}
