/**
 * The number of breeds in the roster: one seed file each in backend/data/breeds.
 *
 * Four suites pin the roster size exactly (breedProfileData, breedDefaultDisciplines,
 * appearancePigmentBreedPriors, syncBreedGeneticProfiles). They read it from here so
 * adding a breed is one number to change, not seven, and the pin stays exact.
 *
 * Contract history: 312 files; owner q337 (2026-11-03) removed the duplicate
 * 'Tennessee Walking' -> 311; q441 (2026-12-02) merged 'Paint Horse' -> 310;
 * q443 (2026-12-03) added 'Exmoor pony' -> 311; Equoria-n67nc (2026-12-11) added
 * 'Guizhou Pony' -> 312; Equoria-tgwpb (2026-12-11) added
 * 'Guoxia' -> 313; Equoria-jdw47 (2026-12-11) added
 * 'Lijiang Pony' -> 314; Equoria-7jp1f (2026-12-11) added
 * 'Mongolian Horse' -> 315; Equoria-rx96z (2026-12-11) added
 * 'Shandan Horse' -> 316; Equoria-gawd4 (2026-12-11) added
 * 'Ujumqin Horse' -> 317; Equoria-hsh5n (2026-12-11) added
 * 'Tibetan Pony' -> 318; Equoria-phbfq (2026-12-11) added
 * 'Yushu Horse' -> 319; Equoria-0e27w (2026-12-11) added
 * 'Charentais' -> 320; Equoria-0r52j (2026-12-11) added
 * 'Highland pony' -> 321; Equoria-0ss51 (2026-12-11) added
 * 'Anadolu Pony' -> 322; Equoria-0v61k (2026-12-11) added
 * 'Hucul pony' -> 323; Equoria-0wgq1 (2026-12-11) added
 * 'Dosanko' -> 324; Equoria-1okro (2026-12-11) added
 * 'Dales Pony' -> 325; Equoria-20bk8 (2026-12-11) added
 * 'Dartmoor pony' -> 326; Equoria-23paf (2026-12-11) added
 * 'Arabo-Friesian' -> 327; Equoria-4d61o (2026-12-11) added
 * 'Cheval du Morvan' -> 328; Equoria-5xfg9 (2026-12-11) added
 * 'Anglo-Norman horse' -> 329; Equoria-7g5xb (2026-12-11) added
 * 'Landais pony' -> 330; Equoria-7uwnz (2026-12-11) added
 * 'Indonesian Racing Horse' -> 331; Equoria-9hn92 (2026-12-11) added
 * 'Java Pony' -> 332; Equoria-ag5lr (2026-12-11) added
 * 'Cuban Paso' -> 333; Equoria-aylkq (2026-12-11) added
 * 'Argentine Polo Pony' -> 334; Equoria-bbobt (2026-12-11) added
 * 'Angevin horse' -> 335; Equoria-bgzgl (2026-12-11) added
 * 'American Miniature Horse' -> 336; Equoria-c8m9t (2026-12-11) added
 * 'Altwürttemberger' -> 337; Equoria-emfyc (2026-12-11) added
 * 'Karacabey horse' -> 338; Equoria-etro2 (2026-12-11) added
 * 'Danish Sport Pony' -> 339; Equoria-ffk87 (2026-12-11) added
 * 'Cuban Trotter' -> 340; Equoria-fpsmw (2026-12-11) added
 * 'American Shetland Pony' -> 341; Equoria-g1wmd (2026-12-11) added
 * 'Lac La Croix Pony' -> 342; Equoria-ht42d (2026-12-11) added
 * 'Corlay horse' -> 343; Equoria-i48p6 (2026-12-11) added
 * 'Amourski' -> 344; Equoria-kbasf (2026-12-11) added
 * 'Dutch Miniature' -> 345; Equoria-l3kbo (2026-12-11) added
 * 'Connemara pony' -> 346; Equoria-oodgh (2026-12-11) added
 * 'Abaco Barb' -> 347; Equoria-lv37e (2026-12-11) added
 * 'Haguard horse' -> 348; Equoria-owk1n (2026-12-11) added
 * 'Chincoteague pony' -> 349; Equoria-plm6c (2026-12-11) added
 * 'AraAppaloosa' -> 350; Equoria-r2uhu (2026-12-11) added
 * 'Dülmener' -> 351; Equoria-rfoye (2026-12-11) added
 * 'Deliboz' -> 352; Equoria-rnx83 (2026-12-11) added
 * 'American Walking Pony' -> 353; Equoria-sl5we (2026-12-11) added
 * 'Kerry Bog Pony' -> 354; Equoria-yxq8n (2026-12-11) added
 * 'Coffin Bay pony' -> 355; Equoria-zkg3e (2026-12-11) added
 * 'Colonial Spanish horse' -> 356; Equoria-zymh3 (2026-12-11) added
 * 'Indian half-bred' -> 357; Equoria-0cvv9 (2026-12-14) added
 * 'Old English Black' -> 358; Equoria-0lhhk (2026-12-11) added
 * 'Misaki horse' -> 359; Equoria-0lhhk (2026-12-11) added
 * 'Australian Riding Pony' -> 360; Equoria-44y94 (2026-12-14) added
 * 'New Forest pony' -> 361; Equoria-1oclg (2026-12-14) added
 * 'Quarter Pony' -> 362; Equoria-3x5fh (2026-12-14) added
 * 'Basuto Pony' -> 363; Equoria-4z5jn (2026-12-14) added.
 * 'Pirinenc Català' -> 364; Equoria-2f3rr (2026-12-14) added.
 * 'Piquira' -> 365; Equoria-40pc8 (2026-12-14) added.
 * 'Navarrin horse' -> 366; Equoria-8gmej (2026-12-14) added.
 * 'Lombok horse' -> 367; Equoria-5t0y3 (2026-12-14) added.
 * 'German Classic Pony' -> 368; Equoria-3wzc2 (2026-12-14) added.
 * 'Limousin horse' -> 369; Equoria-8i6z5 (2026-12-14) added.
 * 'Eriskay Pony' -> 370; Equoria-9crtv (2026-12-14) added.
 * 'Neapolitan horse' -> 371; Equoria-azbku (2026-12-14) added.
 * 'Pozan' -> 372; Equoria-bmg4i (2026-12-14) added.
 * 'Canadian Warmblood' -> 373; Equoria-bvi6j (2026-12-14) added.
 * 'Part-Arabian' -> 374; Equoria-ch5x8 (2026-12-14) added.
 * 'Baixadeiro' -> 375; Equoria-blj1u (2026-12-14) added.
 * 'Monchino' -> 376; Equoria-cujwf (2026-12-14) added.
 * 'Garrano' -> 377; Equoria-9hu3k (2026-12-14) added.
 * 'Miyako horse' -> 378; Equoria-eb5ja (2026-12-14) added.
 * 'Calabrese horse' -> 379; Equoria-cxhw3 (2026-12-14) added.
 * 'Polish Coldblood' -> 380; Equoria-dkjto (2026-12-14) added.
 * 'Petiso Argentino' -> 381; Equoria-dkjwv (2026-12-14) added.
 * 'Mezen horse' -> 382; Equoria-er1mq (2026-12-14) added.
 * 'Lavradeiro' -> 383; Equoria-eggr7 (2026-12-14) added.
 * 'Cauchois horse' -> 384; Equoria-dyf1d (2026-12-14) added.
 * 'Barraquand horse' -> 385; Equoria-58abg (2026-12-14) added.
 * 'Poney du Logone' -> 386; Equoria-f479c (2026-12-14) added.
 * 'Pantaneiro' -> 387; Equoria-f2n3s (2026-12-14) added.
 * 'Lundy Pony' -> 388; Equoria-fetlv (2026-12-14) added.
 * 'Bhirum Pony' -> 389; Equoria-fmeua (2026-12-14) added.
 * 'British Spotted Pony' -> 390; Equoria-g008u (2026-12-14) added.
 * 'Campolina' -> 391; Equoria-gsb9w (2026-12-14) added.
 * 'Carrossier noir du Cotentin' -> 392; Equoria-imk3q (2026-12-14) added.
 * 'North Swedish Horse' -> 393; Equoria-hxur5 (2026-12-14) added.
 * 'Pindos Pony' -> 394; Equoria-jubgm (2026-12-14) added.
 * 'French Saddle Pony' -> 395; Equoria-j07dj (2026-12-14) added.
 * 'Campeiro' -> 396; Equoria-kbwzg (2026-12-14) added.
 * 'Esperia Pony' -> 397; Equoria-kejse (2026-12-14) added.
 * 'North American Sportpony' -> 398; Equoria-c24zs (2026-12-14) added.
 * 'Puruca' -> 399; Equoria-kmmu5 (2026-12-14) added.
 * 'Manipuri pony' -> 400; Equoria-knqir (2026-12-14) added.
 * 'Hackney Pony' -> 401; Equoria-kur12 (2026-12-14) added.
 * 'German Riding Pony' -> 402; Equoria-lcy0w (2026-12-14) added.
 * 'Friesian Sporthorse' -> 403; Equoria-l58we (2026-12-14) added.
 * 'Batak pony' -> 404; Equoria-lkcx0 (2026-12-14) added.
 * 'Faroe pony' -> 405; Equoria-lyqpy (2026-12-14) added.
 * 'Belarusian Harness Horse' -> 406; Equoria-m0yjs (2026-12-14) added.
 * 'Bhimthadi' -> 407; Equoria-n9vo7 (2026-12-14) added.
 * 'French Chaser' -> 408; Equoria-o759a (2026-12-14) added.
 * 'Galician horse' -> 409; Equoria-pahw6 (2026-12-14) added.
 * 'Newfoundland pony' -> 410; Equoria-ntarr (2026-12-14) added.
 * 'Polish Half-bred' -> 411; Equoria-q4w64 (2026-12-14) added.
 * 'Peneia Pony' -> 412; Equoria-qrz5x (2026-12-14) added.
 * 'Australian Pony' -> 413; Equoria-qb08e (2026-12-14) added.
 * 'Moravian Warmblood' -> 414; Equoria-skpgf (2026-12-14) added.
 * 'Canadian Rustic Pony' -> 415; Equoria-soebo (2026-12-14) added.
 * 'Orlov-Rostopchin' -> 416; Equoria-tum3c (2026-12-14) added.
 * 'German Trotter' -> 417; Equoria-tklgj (2026-12-14) added.
 * 'Marajoara' -> 418; Equoria-sog0f (2026-12-14) added.
 * 'Pónei da Terceira' -> 419; Equoria-uzsr7 (2026-12-14) added.
 * 'Merlerault' -> 420; Equoria-vopqi (2026-12-14) added.
 * 'Camargue horse' -> 421; Equoria-vrfd1 (2026-12-14) added.
 * 'Belgian Riding Pony' -> 422; Equoria-vxs6e (2026-12-14) added.
 * 'Gotland Russ' -> 423; Equoria-vow01 (2026-12-14) added.
 * 'Bali Pony' -> 424; Equoria-w3du0 (2026-12-14) added.
 * 'Gypsy horse' -> 425; Equoria-vzd96 (2026-12-14) added.
 * 'Cavallo Romano della Maremma Laziale' -> 426; Equoria-wusnv (2026-12-14) added.
 * 'Bidet horse' -> 427; Equoria-xqf3y (2026-12-14) added.
 * 'Narragansett Pacer' -> 428; Equoria-ynvft (2026-12-14) added.
 * 'Fell pony' -> 429; Equoria-ytucy (2026-12-14) added.
 * 'Canadian Sport Horse' -> 430; Equoria-zg36a (2026-12-14) added.
 * 'Sable Island horse' -> 431; Equoria-1hz1p (2026-12-14) added.
 * 'Sudanese Country-Bred' -> 432; Equoria-5hk2x (2026-12-15) added.
 * 'Timor Pony' -> 433; Equoria-053k3 (2026-12-15) added.
 * 'Shetland pony' -> 434; Equoria-7r8mj (2026-12-15) added.
 * 'Skyros Pony' -> 435; Equoria-9t04m (2026-12-15) added.
 * 'Venezuelan Criollo horse' -> 436; Equoria-89nld (2026-12-15) added.
 * 'Welara' -> 437; Equoria-9t0au (2026-12-14) added.
 * 'Spanish Norman' -> 438; Equoria-dxuby (2026-12-15) added.
 * 'Turkoman horse' -> 439; Equoria-cruak (2026-12-15) added.
 * 'Yorkshire Coach Horse' -> 440; Equoria-in9yu (2026-12-14) added.
 * 'Sandalwood Pony' -> 441; Equoria-f9ys0 (2026-12-15) added.
 * 'Strelets Arab' -> 442; Equoria-l2w2d (2026-12-14) added.
 * 'Trait du Maine' -> 443; Equoria-vv22i (2026-12-15) added.
 * 'Western Sudan Pony' -> 444; Equoria-v0x9q (2026-12-15) added.
 * 'Sumbawa Pony' -> 445; Equoria-zp3pm (2026-12-15) added.
 * 'Spanish Sport Horse' -> 446; Equoria-zcpk4 (2026-12-15) added.
 * 'Gayoe' -> 447; Equoria-a8ol3 (2026-12-15) added.
 * 'Narym Pony' -> 448; Equoria-5xth0 (2026-12-15) added.
 * 'Garron' -> 449; Equoria-9mkgj (2026-12-14) added.
 * 'Galloway pony' -> 450; Equoria-e1wr4 (2026-12-14) added.
 * 'Tswana' -> 451; Equoria-b67g7 (2026-12-14) added.
 * 'Irish Hobby' -> 452; Equoria-1i0cb (2026-12-14) added.
 * 'Mazury horse' -> 453; Equoria-549xy (2026-12-14) added.
 * 'Namaqua Pony' -> 454; Equoria-8ho69 (2026-12-14) added.
 * 'Croatian Warmblood' -> 455; Equoria-c1mts (2026-12-14) added.
 * 'Karelian pony' -> 456; Equoria-ghr7l (2026-12-14) added.
 * 'Dombes half-breed' -> 457; Equoria-le8fn (2026-12-14) added.
 * 'Cheval Lorrain' -> 458; Equoria-ny7t1 (2026-12-14) added.
 * 'Charolais horse' -> 459; Equoria-vdv4a (2026-12-14) added.
 * 'Nisean horse' -> 460; Equoria-ya0cy (2026-12-16) added.
 * 'Camarillo White Horse' -> 461; Equoria-chrj3 (2026-12-14) added.
 * Equoria-gf764 (2026-12-18) removed 'Part-Arabian' -> 460 (owner ruling Q-DESK-943: not a breed or an official cross).
 * Equoria-ibzte (2026-12-18) removed 'Oberlander Horse' -> 459 (owner ruling Q-DESK-945 C: South German Coldblood stays).
 * Each further 'Add <breed>' bead adds one here (a removed breed takes one off).
 */
export const breedRosterCount = 459;
