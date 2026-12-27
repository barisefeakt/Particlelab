import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { BIOMES } from '../sim/biomes';
import { GENOME_SUMMARIES } from '../sim/genome';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from '../sim/organisms';
import { RACES } from '../sim/races';

export type Language = 'en' | 'tr';

const LANG_STORAGE_KEY = 'particlelab.lang.v1';

function readStoredLanguage(): Language {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (raw === 'tr' || raw === 'en') return raw;
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return 'en';
}

function writeStoredLanguage(lang: Language): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    }
  } catch {
    // Ignore storage errors
  }
}

const EN_STRINGS = {
  // Header & collapsed pill
  language: 'Language',
  hide: 'Hide',
  controls: 'Controls',
  openControlsAria: 'Open simulation controls',
  collapseControlsAria: 'Collapse simulation controls',
  collapseControlsTitle: 'Retract controls to top-right button',
  simControlsAria: 'Simulation controls',
  simTimeTitle: 'Elapsed in-game time',
  pts: 'pts',
  orgs: 'orgs',
  sp: 'sp',
  bonds: 'bonds',
  dots: 'dots',
  kids: 'kids',
  secOldSuffix: 's old',

  // Toolbar
  play: 'Play',
  pause: 'Pause',
  designer: 'Designer',
  newWorld: 'New World',
  resetSettings: 'Reset Settings',
  simSpeedAria: 'Simulation speed',

  // Biology & Evolution
  biologyEvolution: 'Biology & Evolution',
  racesEvolution: 'Races & Evolution',
  focus: 'Focus',
  infoSuffix: 'info',
  populationHistory: 'Population History',
  populationHistoryMetaTitle: 'Active distinct species lineages & sexual gene crossovers',
  populationHistoryAria: 'Live population history by race and species lineages',
  lineages: 'Lineages',
  viralTelemetryAria: 'Viral and endosymbiosis telemetry',
  virions: 'Virions',
  virionsTitle: 'Free acellular lytic phage virions',
  infected: 'Infected',
  infectedTitle: 'Currently infected host organisms',
  symbioses: 'Symbioses',
  symbiosesTitle: 'Endosymbiotic organelle assimilation events',
  mutationRate: 'Mutation Rate',
  populationCap: 'Population Cap',
  populationCapTip:
    'Ecosystem stabilizes around this particle target by slowing reproduction, dissolving excess free nutrients, and increasing competition above the cap.',
  showBonds: 'Show Bonds',
  viruses: 'Viruses',
  virusesTitle: 'Toggle acellular lytic phage viruses (kill-the-winner)',
  spawnStarterAria: 'Spawn starter genome',
  spawnAtCenterPrefix: 'Spawn',
  spawnAtCenterSuffix: 'at camera center',
  spawnFood: '+ Food',
  spawnFoodTitle: 'Spawn nutrient cloud',
  spawnLytic: '+ Lytic',
  spawnLyticTitle: 'Release a lytic phage burst targeting the most populous race at camera center',
  spawnTemp: '+ Temp.',
  spawnTempTitle:
    'Release a temperate (lysogenic) virus burst that hides in host DNA across generations',
  customSavedCells: 'Custom Saved Cells',
  edit: 'Edit',
  raceDiplomacy: 'Race Diplomacy (6×6)',
  diplomacyToward: 'toward',
  diplomacyClickCycle: 'click to cycle',

  // Environment & Terrain
  envTerrain: 'Environment & Terrain',
  envManipulator: 'Environment Manipulator',
  reset: 'Reset',
  resetEnvAria: 'Reset environment settings',
  climatePresetsAria: 'Climate presets',
  presetBalanced: 'Balanced',
  presetSolarBloom: 'Solar Bloom',
  presetIceAge: 'Ice Age',
  presetHydrothermal: 'Hydrothermal',
  presetToxicEclipse: 'Toxic Eclipse',
  temperature: 'Temperature',
  temperatureTip:
    'Controls metabolism, viscosity, swimming speed, thermal jitter, and heat stress (Archaea resist up to 70°C).',
  tempCold: 'Cold',
  tempOptimal: 'Optimal',
  tempWarm: 'Warm',
  tempExtremeHeat: 'Extreme Heat',
  lightExposure: 'Light Exposure',
  lightExposureTip:
    'Scales Plant Chloroplast photosynthesis. Above 185%, UV adds mild stress and extra mutations for non-Plants.',
  nutrientRichness: 'Nutrient Richness',
  nutrientRichnessTip: 'Scales Thermal Vent upwelling and ambient nutrient replenishment rate.',
  toxicityAcidity: 'Toxicity / Acidity',
  toxicityTip: 'Drains energy (Armor & Archaea/Fungi resist best) and increases mutation rate.',
  currentStrength: 'Current Strength',
  biomesCurrents: 'Biomes & Currents',
  cavesRocks: 'Caves & Rocks',
  dayNightSeasons: 'Day/Night & Seasons',

  // Physics
  physics: 'Physics',
  globalPhysicsAria: 'Global Physics',
  forceStrength: 'Force Strength',
  interactionRadius: 'Interaction Radius',
  coreRepulsion: 'Core Repulsion (β)',
  fluidViscosity: 'Fluid Viscosity',
  boundaryMode: 'Boundary Mode',
  wrapXY: 'Wrap X/Y',
  softWalls: 'Soft Walls',

  // Camera & Optics
  cameraOptics: 'Camera & Optics',
  viewportMapAria: 'Viewport and Map',
  mapCamera: 'Map & Camera',
  cameraHelpTip:
    'Click an organism to inspect. Left-drag grabs a 3D region. Right-drag pans the camera. Press F11 for fullscreen.',
  cameraControlsLabel: 'Camera controls',
  zoomOut: '− Zoom',
  zoomOutAria: 'Zoom out',
  resetView: 'Reset View',
  zoomIn: '+ Zoom',
  zoomInAria: 'Zoom in',
  opticsDepth: 'Optics & Depth',
  dotSize: 'Dot Size',
  focalDepth: 'Focal Depth',
  foregroundTransparency: 'Foreground Transparency',
  depthBlurIntensity: 'Depth Blur Intensity',

  // Inspector Card
  inspectorAria: 'Selected organism inspector',
  raceGen: 'Race & Gen',
  gen: 'Gen',
  lineageMut: 'Lineage / Mut',
  mut: 'mut',
  biome: 'Biome',
  climate: 'Climate',
  opt: 'Opt',
  toxRes: 'ToxRes',
  waterDepth: 'Water Depth',
  depthShallow: 'Shallow',
  depthMid: 'Mid',
  depthAbyssal: 'Abyssal',
  symbionts: 'Symbionts',
  infection: 'Infection',
  viralLoad: 'Viral Load',
  genome: 'Genome',
  prophageCarrier: 'Prophage Carrier (Dormant)',
  immunity: 'Immunity',
  strainImmune: 'Strain Immune',
  attachment: 'Attachment',
  anchoredOnRock: 'Anchored on Rock',
  anchored: 'Anchored',
  freeDrifting: 'Free-Drifting',
  colonyInterior: 'Interior',
  colonyTip: 'Tip',
  colony: 'Colony',
  instinctsAria: 'Evolved neural instincts',
  brainFood: 'Food',
  brainHunt: 'Hunt',
  brainAvoid: 'Avoid',
  brainFlee: 'Flee',
  brainBold: 'Bold',
  brainPack: 'Pack',
  brainLight: 'Light',
  brainDark: 'Dark',
  brainCave: 'Cave',
  brainOpen: 'Open',
  energy: 'Energy',
  follow: 'Follow',
  following: 'Following',
  clone: 'Clone',

  // World Setup Modal
  worldSetupAria: 'World Setup Planner',
  worldSetupTitle: 'New World Planner',
  worldSetupSub:
    'Choose the map, starting single-celled organisms, and acellular viruses before launching.',
  closeWorldSetupAria: 'Close world setup',
  mapSelection: 'Map Selection',
  moreMapsLater: 'More maps coming later',
  mapActive: 'Active',
  mapSoon: 'Soon',
  startingPlans: 'Starting Plans',
  planBalanced: 'All Species Zoo',
  planClassic6: 'Classic 6 Races',
  planPredators: 'Hunters & Parasites',
  planViralLab: 'Viral Outbreak Lab',
  planBlank: 'Blank Slate (0)',
  singleCelledOrganisms: 'Single-Celled Organisms',
  customOrganismFallback: 'Custom designed organism.',
  initialNutrients: 'Initial Nutrients',
  naturalOutbreaks: 'Natural Outbreaks',
  maxViruses: 'Max Viruses',
  lyticPhage: 'Lytic Phage',
  lyticPhageTip: 'Rapidly infects dominant races and bursts hosts back into nutrients.',
  temperateVirus: 'Temperate Virus',
  temperateVirusTip:
    'Hides silently inside host DNA across generations and erupts under heat, toxicity, or starvation.',
  targetRace: 'Target Race',
  autoDominant: 'Auto (Dominant)',
  planPrefix: 'Plan',
  cells: 'cells',
  food: 'food',
  virionsLower: 'virions',
  quickReset: 'Quick Reset',
  cancel: 'Cancel',
  launchSimulation: 'Launch Simulation',

  // Cell Designer Modal
  designerAria: 'Cell Designer',
  designerTitle: 'Cell & Genome Designer',
  metabolism: 'Metabolism',
  close: 'Close',
  name: 'Name',
  race: 'Race',
  template: 'Template',
  loadTemplate: 'Load template...',
  blankTemplate: 'Blank (1 Core dot)',
  toolPlace: 'Place',
  toolBond: 'Bond',
  toolCut: 'Cut',
  toolDelete: 'Delete',
  canvasHelpTip: 'Drag any dot to move it. Drag empty space to pan, scroll wheel to zoom.',
  canvasHelpLabel: 'Designer canvas help',
  fit: 'Fit',
  fitTitle: 'Fit cell to viewport',
  autoBrace: 'Auto-Brace',
  clear: 'Clear',
  dotRolePalette: 'Dot Role Palette',
  foreignWarnPre: '* Foreign race role: inert on',
  foreignWarnPost: ', acts as bonus nutrition when eaten by another race.',
  zLayerOffset: 'Z-Layer Offset',
  physioClimate: 'Physiology & Climate',
  toxShort: 'tox',
  thrustPower: 'Thrust Power',
  waveSpeed: 'Wave Speed',
  budThreshold: 'Bud Threshold',
  sensorRange: 'Sensor Range',
  bondStiffness: 'Bond Stiffness',
  viralResistance: 'Viral Resistance',
  preferredTemp: 'Preferred Temp',
  toxinResistance: 'Toxin Resistance',
  neuralBrain: 'Neural Brain',
  preyShort: 'Prey',
  foodAttraction: 'Food Attraction',
  huntAvoidPrey: 'Hunt vs Avoid Prey',
  boldFleeThreats: 'Bold vs Flee Threats',
  schoolSoloKin: 'School vs Solo Kin',
  seekLightDark: 'Seek Light vs Dark',
  caveWallOpenSea: 'Cave Wall vs Open Sea',
  colonySymbionts: 'Colony & Symbionts',
  symShort: 'sym',
  colonyPattern: 'Colony Pattern',
  patNone: 'None',
  patChain: 'Chain',
  patBranch: 'Branch',
  patRing: 'Ring',
  maxColonySize: 'Max Colony Size',
  endosymbionts: 'Endosymbionts',
  nativeTag: '(Native)',
  shareCodePlaceholder: 'Paste PLAB1:... share code',
  importBtn: 'Import',
  shareBtn: 'Share',
  saveSpecies: 'Save Species',
  spawnX1: 'Spawn ×1',
  spawnX5: 'Spawn ×5',
  dotFallback: 'Dot',
  // Designer status messages
  statusLoadedPrefix: 'Loaded',
  statusBondCut: 'Bond cut.',
  statusMaxDots: 'Max 22 dots reached.',
  statusTooClose: 'Too close to another dot.',
  statusSelectSecondDot: 'Select a second dot to bond...',
  statusRemovedBond: 'Removed bond.',
  statusBondedDots: 'Bonded dots.',
  statusAutoBraced: 'Auto-braced springs.',
  statusInvalidCode: 'Invalid share code.',
  statusLoadedFromCode: 'from code',
  statusCopiedCode: 'Copied share code!',
  statusCodeInBoxManual: 'Code placed in box (copy manually).',
  statusCodeInBox: 'Code placed in box.',
  statusSavedPrefix: 'Saved',
  statusSpawnedPrefix: 'Spawned',
} as const;

export type TranslationKey = keyof typeof EN_STRINGS;

const TR_STRINGS: Record<TranslationKey, string> = {
  // Header & collapsed pill
  language: 'Dil',
  hide: 'Gizle',
  controls: 'Kontroller',
  openControlsAria: 'Simülasyon kontrollerini aç',
  collapseControlsAria: 'Simülasyon kontrollerini daralt',
  collapseControlsTitle: 'Kontrolleri sağ üst düğmeye küçült',
  simControlsAria: 'Simülasyon kontrolleri',
  simTimeTitle: 'Geçen oyun içi süre',
  pts: 'prç',
  orgs: 'org',
  sp: 'tür',
  bonds: 'bağ',
  dots: 'nokta',
  kids: 'yavru',
  secOldSuffix: 'sn',

  // Toolbar
  play: 'Oynat',
  pause: 'Duraklat',
  designer: 'Tasarımcı',
  newWorld: 'Yeni Dünya',
  resetSettings: 'Ayarları Sıfırla',
  simSpeedAria: 'Simülasyon hızı',

  // Biology & Evolution
  biologyEvolution: 'Biyoloji ve Evrim',
  racesEvolution: 'Irklar ve Evrim',
  focus: 'Odak',
  infoSuffix: 'bilgi',
  populationHistory: 'Nüfus Geçmişi',
  populationHistoryMetaTitle: 'Aktif farklı tür soyları ve eşeyli gen geçişleri',
  populationHistoryAria: 'Irk ve tür soylarına göre canlı nüfus geçmişi',
  lineages: 'Soylar',
  viralTelemetryAria: 'Viral ve endosimbiyoz verileri',
  virions: 'Virionlar',
  virionsTitle: 'Serbest hücresiz litik faj virionları',
  infected: 'Enfekte',
  infectedTitle: 'Şu anda enfekte konak organizmalar',
  symbioses: 'Simbiyozlar',
  symbiosesTitle: 'Endosimbiyotik organel özümseme olayları',
  mutationRate: 'Mutasyon Oranı',
  populationCap: 'Nüfus Sınırı',
  populationCapTip:
    'Ekosistem, sınırın üstünde üremeyi yavaşlatarak, fazla serbest besinleri çözerek ve rekabeti artırarak bu parçacık hedefi etrafında dengelenir.',
  showBonds: 'Bağları Göster',
  viruses: 'Virüsler',
  virusesTitle: 'Hücresiz litik faj virüslerini aç/kapat (baskın olanı dengeleme)',
  spawnStarterAria: 'Başlangıç genomu üret',
  spawnAtCenterPrefix: 'Kamera merkezinde',
  spawnAtCenterSuffix: 'üret',
  spawnFood: '+ Besin',
  spawnFoodTitle: 'Besin bulutu oluştur',
  spawnLytic: '+ Litik',
  spawnLyticTitle: 'Kamera merkezinde en kalabalık ırkı hedefleyen litik faj patlaması sal',
  spawnTemp: '+ Ilımlı',
  spawnTempTitle:
    'Nesiller boyunca konak DNA’sında gizlenen ılımlı (lizojenik) virüs patlaması sal',
  customSavedCells: 'Kayıtlı Özel Hücreler',
  edit: 'Düzenle',
  raceDiplomacy: 'Irk Diplomasisi (6×6)',
  diplomacyToward: '→',
  diplomacyClickCycle: 'değiştirmek için tıkla',

  // Environment & Terrain
  envTerrain: 'Ortam ve Arazi',
  envManipulator: 'Ortam Düzenleyici',
  reset: 'Sıfırla',
  resetEnvAria: 'Ortam ayarlarını sıfırla',
  climatePresetsAria: 'İklim şablonları',
  presetBalanced: 'Dengeli',
  presetSolarBloom: 'Güneş Patlaması',
  presetIceAge: 'Buzul Çağı',
  presetHydrothermal: 'Hidrotermal',
  presetToxicEclipse: 'Zehirli Tutulma',
  temperature: 'Sıcaklık',
  temperatureTip:
    'Metabolizmayı, viskoziteyi, yüzme hızını, termal titreşimi ve ısı stresini belirler (Arkeler 70°C’ye kadar dayanır).',
  tempCold: 'Soğuk',
  tempOptimal: 'İdeal',
  tempWarm: 'Ilık',
  tempExtremeHeat: 'Aşırı Sıcak',
  lightExposure: 'Işık Şiddeti',
  lightExposureTip:
    'Bitki Kloroplast fotosentezini ölçekler. %185 üstünde UV, bitki dışı canlılara hafif stres ve ek mutasyon ekler.',
  nutrientRichness: 'Besin Zenginliği',
  nutrientRichnessTip: 'Termal Baca çıkışını ve ortam besin yenilenme hızını ölçekler.',
  toxicityAcidity: 'Zehirlilik / Asitlik',
  toxicityTip: 'Enerji tüketir (Zırh ile Arke/Mantarlar en iyi direnir) ve mutasyon oranını artırır.',
  currentStrength: 'Akıntı Gücü',
  biomesCurrents: 'Biyomlar ve Akıntılar',
  cavesRocks: 'Mağaralar ve Kayalar',
  dayNightSeasons: 'Gece/Gündüz ve Mevsimler',

  // Physics
  physics: 'Fizik',
  globalPhysicsAria: 'Genel Fizik',
  forceStrength: 'Kuvvet Gücü',
  interactionRadius: 'Etkileşim Yarıçapı',
  coreRepulsion: 'Çekirdek İtmesi (β)',
  fluidViscosity: 'Sıvı Viskozitesi',
  boundaryMode: 'Sınır Modu',
  wrapXY: 'X/Y Sar',
  softWalls: 'Yumuşak Duvarlar',

  // Camera & Optics
  cameraOptics: 'Kamera ve Optik',
  viewportMapAria: 'Görünüm ve Harita',
  mapCamera: 'Harita ve Kamera',
  cameraHelpTip:
    'İncelemek için organizmaya tıkla. Sol sürükleme 3B bölge taşır. Sağ sürükleme kamerayı kaydırır. Tam ekran için F11.',
  cameraControlsLabel: 'Kamera kontrolleri',
  zoomOut: '− Uzaklaş',
  zoomOutAria: 'Uzaklaştır',
  resetView: 'Görünümü Sıfırla',
  zoomIn: '+ Yakınlaş',
  zoomInAria: 'Yakınlaştır',
  opticsDepth: 'Optik ve Derinlik',
  dotSize: 'Nokta Boyutu',
  focalDepth: 'Odak Derinliği',
  foregroundTransparency: 'Ön Plan Saydamlığı',
  depthBlurIntensity: 'Derinlik Bulanıklığı',

  // Inspector Card
  inspectorAria: 'Seçili organizma inceleyici',
  raceGen: 'Irk ve Nesil',
  gen: 'Nesil',
  lineageMut: 'Soy / Mut',
  mut: 'mut',
  biome: 'Biyom',
  climate: 'İklim',
  opt: 'İdeal',
  toxRes: 'ZehirDir',
  waterDepth: 'Su Derinliği',
  depthShallow: 'Sığ',
  depthMid: 'Orta',
  depthAbyssal: 'Derin',
  symbionts: 'Simbiyontlar',
  infection: 'Enfeksiyon',
  viralLoad: 'Viral Yük',
  genome: 'Genom',
  prophageCarrier: 'Profaj Taşıyıcısı (Uykuda)',
  immunity: 'Bağışıklık',
  strainImmune: 'Suşa Bağışık',
  attachment: 'Bağlanma',
  anchoredOnRock: 'Kayaya Tutunmuş',
  anchored: 'Tutunmuş',
  freeDrifting: 'Serbest Yüzen',
  colonyInterior: 'İç',
  colonyTip: 'Uç',
  colony: 'Koloni',
  instinctsAria: 'Evrimleşmiş sinirsel içgüdüler',
  brainFood: 'Besin',
  brainHunt: 'Avla',
  brainAvoid: 'Kaçın',
  brainFlee: 'Kaç',
  brainBold: 'Cesur',
  brainPack: 'Sürü',
  brainLight: 'Işık',
  brainDark: 'Karanlık',
  brainCave: 'Mağara',
  brainOpen: 'Açık',
  energy: 'Enerji',
  follow: 'Takip Et',
  following: 'Takip Ediliyor',
  clone: 'Klonla',

  // World Setup Modal
  worldSetupAria: 'Dünya Kurulum Planlayıcısı',
  worldSetupTitle: 'Yeni Dünya Planlayıcısı',
  worldSetupSub:
    'Başlatmadan önce haritayı, başlangıç tek hücreli organizmalarını ve hücresiz virüsleri seç.',
  closeWorldSetupAria: 'Dünya kurulumunu kapat',
  mapSelection: 'Harita Seçimi',
  moreMapsLater: 'Daha fazla harita yakında',
  mapActive: 'Aktif',
  mapSoon: 'Yakında',
  startingPlans: 'Başlangıç Planları',
  planBalanced: 'Tüm Türler',
  planClassic6: 'Klasik 6 Irk',
  planPredators: 'Avcılar ve Parazitler',
  planViralLab: 'Viral Salgın Labı',
  planBlank: 'Boş Dünya (0)',
  singleCelledOrganisms: 'Tek Hücreli Organizmalar',
  customOrganismFallback: 'Özel tasarlanmış organizma.',
  initialNutrients: 'Başlangıç Besini',
  naturalOutbreaks: 'Doğal Salgınlar',
  maxViruses: 'Maks. Virüs',
  lyticPhage: 'Litik Faj',
  lyticPhageTip: 'Baskın ırkları hızla enfekte eder ve konakları besine dönüştürerek patlatır.',
  temperateVirus: 'Ilımlı Virüs',
  temperateVirusTip:
    'Nesiller boyunca konak DNA’sında sessizce gizlenir; ısı, zehir veya açlık altında ortaya çıkar.',
  targetRace: 'Hedef Irk',
  autoDominant: 'Oto (Baskın)',
  planPrefix: 'Plan',
  cells: 'hücre',
  food: 'besin',
  virionsLower: 'virion',
  quickReset: 'Hızlı Sıfırla',
  cancel: 'İptal',
  launchSimulation: 'Simülasyonu Başlat',

  // Cell Designer Modal
  designerAria: 'Hücre Tasarımcısı',
  designerTitle: 'Hücre ve Genom Tasarımcısı',
  metabolism: 'Metabolizma',
  close: 'Kapat',
  name: 'Ad',
  race: 'Irk',
  template: 'Şablon',
  loadTemplate: 'Şablon yükle...',
  blankTemplate: 'Boş (1 Çekirdek)',
  toolPlace: 'Yerleştir',
  toolBond: 'Bağla',
  toolCut: 'Kes',
  toolDelete: 'Sil',
  canvasHelpTip:
    'Taşımak için herhangi bir noktayı sürükle. Kaydırmak için boş alanı sürükle, yakınlaştırmak için tekerleği kullan.',
  canvasHelpLabel: 'Tasarımcı tuvali yardımı',
  fit: 'Sığdır',
  fitTitle: 'Hücreyi görünüme sığdır',
  autoBrace: 'Oto-Destek',
  clear: 'Temizle',
  dotRolePalette: 'Nokta Rol Paleti',
  foreignWarnPre: '* Yabancı ırk rolü:',
  foreignWarnPost: 'için işlevsizdir; başka bir ırk yediğinde ek besin sağlar.',
  zLayerOffset: 'Z-Katman Kayması',
  physioClimate: 'Fizyoloji ve İklim',
  toxShort: 'zehir',
  thrustPower: 'İtki Gücü',
  waveSpeed: 'Dalga Hızı',
  budThreshold: 'Bölünme Eşiği',
  sensorRange: 'Duyu Menzili',
  bondStiffness: 'Bağ Sertliği',
  viralResistance: 'Viral Direnç',
  preferredTemp: 'İdeal Sıcaklık',
  toxinResistance: 'Toksin Direnci',
  neuralBrain: 'Sinirsel Beyin',
  preyShort: 'Av',
  foodAttraction: 'Besin Çekimi',
  huntAvoidPrey: 'Avla / Kaçın',
  boldFleeThreats: 'Tehdide Cesur / Kaç',
  schoolSoloKin: 'Sürü / Yalnız',
  seekLightDark: 'Işık / Karanlık',
  caveWallOpenSea: 'Mağara / Açık Deniz',
  colonySymbionts: 'Koloni ve Simbiyontlar',
  symShort: 'sim',
  colonyPattern: 'Koloni Deseni',
  patNone: 'Yok',
  patChain: 'Zincir',
  patBranch: 'Dal',
  patRing: 'Halka',
  maxColonySize: 'Maks. Koloni Boyutu',
  endosymbionts: 'Endosimbiyontlar',
  nativeTag: '(Doğal)',
  shareCodePlaceholder: 'PLAB1:... paylaşım kodunu yapıştır',
  importBtn: 'İçe Aktar',
  shareBtn: 'Paylaş',
  saveSpecies: 'Türü Kaydet',
  spawnX1: 'Üret ×1',
  spawnX5: 'Üret ×5',
  dotFallback: 'Nokta',
  // Designer status messages
  statusLoadedPrefix: 'Yüklendi:',
  statusBondCut: 'Bağ kesildi.',
  statusMaxDots: 'Maksimum 22 noktaya ulaşıldı.',
  statusTooClose: 'Başka bir noktaya çok yakın.',
  statusSelectSecondDot: 'Bağlamak için ikinci bir nokta seç...',
  statusRemovedBond: 'Bağ kaldırıldı.',
  statusBondedDots: 'Noktalar bağlandı.',
  statusAutoBraced: 'Yaylar otomatik desteklendi.',
  statusInvalidCode: 'Geçersiz paylaşım kodu.',
  statusLoadedFromCode: 'koddan yüklendi',
  statusCopiedCode: 'Paylaşım kodu kopyalandı!',
  statusCodeInBoxManual: 'Kod kutuya yazıldı (elle kopyala).',
  statusCodeInBox: 'Kod kutuya yazıldı.',
  statusSavedPrefix: 'Kaydedildi:',
  statusSpawnedPrefix: 'Üretildi:',
};

const TR_RACES: Record<number, { name: string; short: string; summary: string }> = {
  0: {
    name: 'Bitkiler',
    short: 'Bitki',
    summary: 'Fototroflar — Kloroplastlar Güneşli Sığlıklarda ışık toplar.',
  },
  1: {
    name: 'Arkeler',
    short: 'Arke',
    summary: 'Kemotroflar — Kemosentetikler Termal Bacalar ve karanlık derinliklerde gelişir.',
  },
  2: {
    name: 'Mantarlar',
    short: 'Mantar',
    summary: 'Ayrıştırıcılar — Hifler uzaktaki besinleri ve ölen biyokütleyi emer.',
  },
  3: {
    name: 'Bakteriler',
    short: 'Bakteri',
    summary: 'Hareketli avcılar — Toksin, rakiplere karşı atılım hızını ve enerji emilimini artırır.',
  },
  4: {
    name: 'Protistler',
    short: 'Protist',
    summary: 'Çok yönlü ökaryotlar — Kofullar uzaktaki besinleri yutar ve simbiyontları kolayca özümser.',
  },
  5: {
    name: 'Fauna',
    short: 'Fauna',
    summary: 'Koordineli mikro-fauna — Sinapslar duyuları, atılımları ve çok hücreli hareketi güçlendirir.',
  },
};

const TR_BIOMES: Record<number, { name: string; short: string; summary: string }> = {
  0: { name: 'Güneşli Sığlıklar', short: 'Sığlık', summary: '+Işık · Sakin Yuva' },
  1: { name: 'Abisal Çukur', short: 'Çukur', summary: 'Az Işık · +Avcılık' },
  2: { name: 'Termal Bacalar', short: 'Bacalar', summary: '+Enerji · Yukarı Akıntı' },
  3: { name: 'Jet Akıntısı', short: 'Akıntı', summary: 'Hızlı Sıvı Akıntıları' },
};

const TR_BIOME_BY_EN: Record<string, string> = {
  'Sunlit Shallows': 'Güneşli Sığlıklar',
  'Abyssal Trench': 'Abisal Çukur',
  'Thermal Vents': 'Termal Bacalar',
  'Jet Stream': 'Jet Akıntısı',
};

const TR_ROLES: Record<number, { name: string; desc: string }> = {
  0: {
    name: 'Kas',
    desc: 'Bağlı organizmaları yön doğrultusunda dalga vuruşlarıyla ilerletir.',
  },
  1: {
    name: 'Ağız',
    desc: 'Serbest besinleri emer ve rakip organizmalardan enerji çeker.',
  },
  2: {
    name: 'Zar',
    desc: 'Organizmanın gövdesini ve yay kafesini oluşturan yapısal nokta.',
  },
  3: {
    name: 'Duyu',
    desc: 'Bağlı kasları yönlendirmek için yakındaki besin, av ve tehditleri algılar.',
  },
  4: {
    name: 'Çekirdek',
    desc: 'Enerji depolar/paylaşır ve dolduğunda mutasyonlu bir yavru oluşturur.',
  },
  5: {
    name: 'Besin',
    desc: 'Ağızlar ve hifler tarafından tüketilen serbest enerji noktası.',
  },
  6: {
    name: 'Zırh',
    desc: 'Saldıran ağızları geri püskürten ağır savunma plakası.',
  },
  7: {
    name: 'Kloroplast',
    desc: 'Bitkiye özel: Güneşli Sığlıklarda ışık enerjisi toplar.',
  },
  8: {
    name: 'Kemosentez',
    desc: 'Arkeye özel: Termal Bacalar yakınında ısı enerjisi üretir.',
  },
  9: {
    name: 'Hif',
    desc: 'Mantare özel: uzaktaki besinleri ve ölen biyokütleyi ayrıştırır.',
  },
  10: {
    name: 'Toksin',
    desc: 'Bakteriye özel: rakiplere karşı atılım hızını ve enerji emilimini artırır.',
  },
  11: {
    name: 'Kök',
    desc: 'Kaya/mağara yüzeylerine tutunur, mineral damarlarından enerji çeker ve duvar diplerindeki besinleri toplar (kökü kopan Bitki/Mantarlar zayıflar).',
  },
  12: {
    name: 'Bağ',
    desc: 'Dallanmış mercan ve çok hücreli koloniler oluşturmak için akraba veya aynı ırktan Bağ noktalarıyla kilitlenir.',
  },
  13: {
    name: 'Koful',
    desc: 'Protiste özel: yakındaki besinleri yutar, enerji maliyetini düşürür ve endosimbiyozu 3× artırır.',
  },
  14: {
    name: 'Sinaps',
    desc: 'Faunaya özel: görüşü, koordineli av atılımlarını ve çok hücreli yönlendirmeyi güçlendirir.',
  },
};

const TR_ROLE_LABEL_BY_EN: Record<string, string> = {
  Muscle: 'Kas',
  Mouth: 'Ağız',
  Membrane: 'Zar',
  Sensor: 'Duyu',
  Core: 'Çekirdek',
  Nutrient: 'Besin',
  Armor: 'Zırh',
  Chloroplast: 'Kloroplast',
  Chemosynth: 'Kemosentez',
  Hypha: 'Hif',
  Toxin: 'Toksin',
  Root: 'Kök',
  Link: 'Bağ',
  Vacuole: 'Koful',
  Synapse: 'Sinaps',
};

const TR_MAPS: Record<string, { name: string; desc: string }> = {
  archipelago: {
    name: 'Takımada Havzası',
    desc: 'Mağaralar, sığ göletler, termal yarıklar ve abisal çukurlar',
  },
  'tidal-atoll': {
    name: 'Gelgit Atolü ve Resif',
    desc: 'Dairesel sığ lagün, 4 gelgit besin geçidi ve derin dış okyanus',
  },
  'abyssal-caves': {
    name: 'Abisal Mağaralar',
    desc: '3 büyük mağarayı bağlayan dar kaya tünelleri, loş ışık ve hafif zehirlilik',
  },
  'cryo-glacier': {
    name: 'Buzul Kristal Yarığı',
    desc: 'Sıfır altı kristal kuleler, dallı buz kümeleri ve donmuş kanallar',
  },
};

const EN_MAPS: Record<string, { name: string; desc: string }> = {
  archipelago: {
    name: 'Archipelago Basin',
    desc: 'Caves, shallow ponds, thermal rifts & abyssal trenches',
  },
  'tidal-atoll': {
    name: 'Tidal Atoll & Reef',
    desc: 'Circular shallow lagoon, 4 tidal nutrient gates & deep outer abyss',
  },
  'abyssal-caves': {
    name: 'Abyssal Caves',
    desc: 'Tight negative-space rock tunnels linking 3 big caverns, dim light & mild toxicity',
  },
  'cryo-glacier': {
    name: 'Glacial Crystal Rift',
    desc: 'Sub-zero crystalline spires, branched ice clusters & frozen channels',
  },
};

const TR_SPECIES: Record<string, { name: string; short?: string; summary: string }> = {
  'sun-rosette': {
    name: 'Güneş Rozeti',
    short: 'Rozet',
    summary: 'Sığ ve sakin göletlerde güneş ışığını emer.',
  },
  'vent-archon': {
    name: 'Baca Arkonu',
    short: 'Arkon',
    summary: 'Sıcak bacaların çevresinde yaşar ve aşırı ısıya dayanır.',
  },
  'mycelium-drifter': {
    name: 'Miselyum Gezgini',
    short: 'Miselyum',
    summary: 'Ölü maddeyle beslenir ve zincirler oluşturur.',
  },
  'grazer-swimmer': {
    name: 'Otçul Yüzücü',
    short: 'Yüzücü',
    summary: 'Besin kovalayan hızlı tek hücreli bakteri.',
  },
  'apex-hunter': {
    name: 'Zirve Avcısı',
    short: 'Avcı',
    summary: 'Keskin duyulu ve çeneli sürü avcısı.',
  },
  'crawler-worm': {
    name: 'Sürüngen Solucan',
    short: 'Solucan',
    summary: 'Sürünen zincirler oluşturan bölmeli hayvan.',
  },
  'rooted-kelp': {
    name: 'Köklü Yosun',
    short: 'Yosun',
    summary: 'Güneşli kaya duvarlarına tutunur ve mineralleri emer.',
  },
  'coral-polyp': {
    name: 'Mercan Polipi',
    short: 'Mercan',
    summary: 'Kayaya sabitlenir ve dallanan kolonilere büyür.',
  },
  'armored-reef': {
    name: 'Zırhlı Resif',
    short: 'Resif',
    summary: 'Saldıran ağızları püskürten ağır zırhlı koloni.',
  },
  'ciliate-feeder': {
    name: 'Kirpikli Besleyici',
    short: 'Kirpikli',
    summary: 'Yakındaki besinleri içeri çeken küçük bir girdap oluşturur.',
  },
  'cyano-filament': {
    name: 'Siyano İpliği',
    short: 'Siyano',
    summary: 'Parlak yüzeye yakın bağlı zincirler halinde yüzer.',
  },
  'slime-mold': {
    name: 'Cıvık Mantar',
    short: 'Cıvık',
    summary: 'Tokken yalnız yaşar, acıktığında zincirler kurar.',
  },
  'bdellovibrio-parasite': {
    name: 'Bdellovibrio',
    short: 'Parazit',
    summary: 'Daha büyük hücrelere yapışan minik parazit.',
  },
  'silica-diatom': {
    name: 'Silika Diyatom',
    short: 'Diyatom',
    summary: 'Yüksek virüs direncine sahip zırhlı plankton.',
  },
  'acid-halophile': {
    name: 'Asit Halofili',
    short: 'Halofil',
    summary: 'Zehirli sularda hasar almak yerine gelişir.',
  },
  'abyss-methanogen': {
    name: 'Abisal Metanojen',
    short: 'Metanojen',
    summary: 'Karanlık derin okyanusta baca olmadan beslenir.',
  },
  'cryo-archaea': {
    name: 'Kriyo Arke',
    short: 'Kriyo',
    summary: 'Soğuk suyu sever ve küçük halka kolonileri kurar.',
  },
  'cave-lichen': {
    name: 'Mağara Likeni',
    short: 'Liken',
    summary: 'Karanlık mağara duvarlarında dallanan örtüler halinde büyür.',
  },
  'snare-fungus': {
    name: 'Tuzak Mantarı',
    short: 'Tuzak',
    summary: 'Geçen hücreleri yakalayıp yiyen avcı mantar.',
  },
  'spore-yeast': {
    name: 'Spor Mayası',
    short: 'Maya',
    summary: 'Küçük ve hızlı üreyen ayrıştırıcı hücre.',
  },
  'biofilm-bacillus': {
    name: 'Biyofilm Basili',
    short: 'Basil',
    summary: 'Kısa çubuk şeklinde bakteri zincirleri oluşturur.',
  },
  'volvox-colony': {
    name: 'Volvox Kolonisi',
    short: 'Volvox',
    summary: 'İçi boş halkalar oluşturan fotosentetik protist.',
  },
  'hydra-polyp': {
    name: 'Hidra Polipi',
    short: 'Hidra',
    summary: 'Kayalara tutunur ve geçen avlara pusu kurar.',
  },
  'rock-moss': {
    name: 'Kaya Yosunu',
    short: 'KayaYos.',
    summary: 'Çift kök ve yan bağlarla kaya yüzeyini kaplayıp mineral ve loş ışık toplayan yosun.',
  },
};

const TR_SPECIES_BY_EN: Record<string, string> = {};
const EN_CATALOG_NAME_BY_ID: Record<string, string> = {
  'sun-rosette': 'Sun Rosette',
  'vent-archon': 'Vent Archon',
  'mycelium-drifter': 'Mycelium Drifter',
  'grazer-swimmer': 'Grazer Swimmer',
  'apex-hunter': 'Apex Hunter',
  'crawler-worm': 'Crawler Worm',
  'rooted-kelp': 'Rooted Kelp',
  'coral-polyp': 'Coral Polyp',
  'armored-reef': 'Armored Reef',
  'ciliate-feeder': 'Ciliate Feeder',
  'cyano-filament': 'Cyano Filament',
  'slime-mold': 'Slime Mold',
  'bdellovibrio-parasite': 'Bdellovibrio',
  'silica-diatom': 'Silica Diatom',
  'acid-halophile': 'Acid Halophile',
  'abyss-methanogen': 'Abyss Methanogen',
  'cryo-archaea': 'Cryo Archaea',
  'cave-lichen': 'Cave Lichen',
  'snare-fungus': 'Snare Fungus',
  'spore-yeast': 'Spore Yeast',
  'biofilm-bacillus': 'Biofilm Bacillus',
  'volvox-colony': 'Volvox Colony',
  'hydra-polyp': 'Hydra Polyp',
  'rock-moss': 'Rock Moss',
};
for (const [id, enName] of Object.entries(EN_CATALOG_NAME_BY_ID)) {
  if (TR_SPECIES[id]) TR_SPECIES_BY_EN[enName] = TR_SPECIES[id].name;
}

const TR_SEASONS: Record<string, string> = {
  Spring: 'İlkbahar',
  Summer: 'Yaz',
  Autumn: 'Sonbahar',
  Winter: 'Kış',
};

const TR_TIME_OF_DAY: Record<string, string> = {
  Dawn: 'Şafak',
  Day: 'Gündüz',
  Dusk: 'Alacakaranlık',
  Night: 'Gece',
};

const TR_AI_STATES: Record<string, string> = {
  foraging: 'beslenme',
  hunting: 'avlanma',
  fleeing: 'kaçış',
  budding: 'tomurcuk',
};

const TR_SPECIATED_PREFIXES: readonly (readonly [string, string])[] = [
  ['Symbio-', 'Simbiyo-'],
  ['Frost ', 'Buz '],
  ['Thermo-', 'Termo-'],
  ['Acid-', 'Asit-'],
];

const TR_SPECIATED_RACE_WORDS: Record<string, string> = {
  Plant: 'Bitki',
  Archaea: 'Arke',
  Fungi: 'Mantar',
  Bacteria: 'Bakteri',
  Protist: 'Protist',
  Fauna: 'Fauna',
};

const TR_SPECIATED_STEMS: Record<string, string> = {
  'Venom Hunter': 'Zehirli Avcı',
  'Trench Hunter': 'Çukur Avcısı',
  'Armored Stalker': 'Zırhlı Avcı',
  'Shell Reef': 'Kabuklu Resif',
  'Venom Crawler': 'Zehirli Sürüngen',
  'Cave Crawler': 'Mağara Sürüngeni',
  'Armored Swimmer': 'Zırhlı Yüzücü',
  'Pack Swimmer': 'Sürü Yüzücüsü',
  'Raft Swimmer': 'Sal Yüzücüsü',
};

const TR_SPECIATED_ADJ: Record<string, string> = {
  Stalker: 'Avcı',
  Coral: 'Mercan',
  Colony: 'Koloni',
  Serpent: 'Yılan',
  Drifter: 'Gezgin',
  Cluster: 'Küme',
  Anchored: 'Tutunmuş',
  Abyss: 'Abisal',
  Evolved: 'Evrimleşmiş',
};

const TR_VALIDATION_ERRORS: Record<string, string> = {
  'Requires at least 5 dots.': 'En az 5 nokta gerekli.',
  'Maximum 22 dots allowed.': 'En fazla 22 noktaya izin verilir.',
  'Requires at least 1 Core dot.': 'En az 1 Çekirdek noktası gerekli.',
  'Connect dots with at least 4 bonds.': 'Noktaları en az 4 bağ ile birleştir.',
  'Contains an invalid bond endpoint.': 'Geçersiz bir bağ uç noktası içeriyor.',
};

export interface I18nContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey) => string;
  raceName: (raceId: number) => string;
  raceShort: (raceId: number) => string;
  raceSummary: (raceId: number) => string;
  biomeName: (biomeId: number) => string;
  biomeShort: (biomeId: number) => string;
  biomeSummary: (biomeId: number) => string;
  translateBiomeName: (name: string) => string;
  roleName: (roleId: number) => string;
  roleDesc: (roleId: number) => string;
  translateRoleLabel: (enLabel: string) => string;
  mapName: (mapId: string) => string;
  mapDesc: (mapId: string) => string;
  speciesName: (genomeId: string, fallbackName: string) => string;
  speciesShort: (genomeId: string, fallbackName: string) => string;
  speciesSummary: (genomeId: string, isCustom: boolean | undefined, raceId: number) => string;
  translateOrganismName: (name: string) => string;
  seasonName: (name: string) => string;
  timeOfDay: (name: string) => string;
  aiState: (state: string) => string;
  translateValidationError: (err: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function makeValue(lang: Language, setLang: (l: Language) => void): I18nContextValue {
  const dict = lang === 'tr' ? TR_STRINGS : EN_STRINGS;
  return {
    lang,
    setLang,
    t: (key) => dict[key],
    raceName: (id) => (lang === 'tr' ? TR_RACES[id]?.name : undefined) ?? RACES[id]?.name ?? 'Unknown',
    raceShort: (id) =>
      (lang === 'tr' ? TR_RACES[id]?.short : undefined) ?? RACES[id]?.shortName ?? 'Unknown',
    raceSummary: (id) =>
      (lang === 'tr' ? TR_RACES[id]?.summary : undefined) ?? RACES[id]?.summary ?? '',
    biomeName: (id) => (lang === 'tr' ? TR_BIOMES[id]?.name : undefined) ?? BIOMES[id]?.name ?? '',
    biomeShort: (id) =>
      (lang === 'tr' ? TR_BIOMES[id]?.short : undefined) ?? BIOMES[id]?.shortName ?? '',
    biomeSummary: (id) =>
      (lang === 'tr' ? TR_BIOMES[id]?.summary : undefined) ?? BIOMES[id]?.summary ?? '',
    translateBiomeName: (name) => (lang === 'tr' ? TR_BIOME_BY_EN[name] ?? name : name),
    roleName: (id) => (lang === 'tr' ? TR_ROLES[id]?.name : undefined) ?? ROLE_LABELS[id] ?? `Role ${id}`,
    roleDesc: (id) => (lang === 'tr' ? TR_ROLES[id]?.desc : undefined) ?? ROLE_DESCRIPTIONS[id] ?? '',
    translateRoleLabel: (enLabel) => (lang === 'tr' ? TR_ROLE_LABEL_BY_EN[enLabel] ?? enLabel : enLabel),
    mapName: (id) =>
      (lang === 'tr' ? TR_MAPS[id]?.name : EN_MAPS[id]?.name) ?? EN_MAPS[id]?.name ?? id,
    mapDesc: (id) =>
      (lang === 'tr' ? TR_MAPS[id]?.desc : EN_MAPS[id]?.desc) ?? EN_MAPS[id]?.desc ?? '',
    speciesName: (id, fallback) =>
      lang === 'tr' ? TR_SPECIES[id]?.name ?? fallback : fallback,
    speciesShort: (id, fallback) =>
      lang === 'tr'
        ? TR_SPECIES[id]?.short ?? fallback.split(' ')[0]
        : fallback.split(' ')[0],
    speciesSummary: (id, isCustom, raceId) => {
      if (lang === 'tr') {
        if (TR_SPECIES[id]) return TR_SPECIES[id].summary;
        if (isCustom) return TR_STRINGS.customOrganismFallback;
        return TR_RACES[raceId]?.summary ?? '';
      }
      return (
        GENOME_SUMMARIES[id] ??
        (isCustom ? EN_STRINGS.customOrganismFallback : RACES[raceId]?.summary ?? '')
      );
    },
    translateOrganismName: (name) => {
      if (lang !== 'tr') return name;
      if (TR_SPECIES_BY_EN[name]) return TR_SPECIES_BY_EN[name];
      let prefixTr = '';
      let stem = name;
      for (const [enPre, trPre] of TR_SPECIATED_PREFIXES) {
        if (stem.startsWith(enPre)) {
          prefixTr = trPre;
          stem = stem.slice(enPre.length);
          break;
        }
      }
      if (TR_SPECIATED_STEMS[stem]) {
        return `${prefixTr}${TR_SPECIATED_STEMS[stem]}`;
      }
      const spaceIdx = stem.indexOf(' ');
      if (spaceIdx > 0) {
        const adj = stem.slice(0, spaceIdx);
        const rw = stem.slice(spaceIdx + 1);
        if (TR_SPECIATED_ADJ[adj] && TR_SPECIATED_RACE_WORDS[rw]) {
          return `${prefixTr}${TR_SPECIATED_ADJ[adj]} ${TR_SPECIATED_RACE_WORDS[rw]}`;
        }
      }
      return name;
    },
    seasonName: (name) => (lang === 'tr' ? TR_SEASONS[name] ?? name : name),
    timeOfDay: (name) => (lang === 'tr' ? TR_TIME_OF_DAY[name] ?? name : name),
    aiState: (state) => (lang === 'tr' ? TR_AI_STATES[state] ?? state : state),
    translateValidationError: (err) => (lang === 'tr' ? TR_VALIDATION_ERRORS[err] ?? err : err),
  };
}

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(readStoredLanguage);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const setLang = (next: Language) => {
    setLangState(next);
    writeStoredLanguage(next);
  };

  const value = useMemo(() => makeValue(lang, setLang), [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

const DEFAULT_VALUE = makeValue('en', () => undefined);

export function useI18n(): I18nContextValue {
  return useContext(I18nContext) ?? DEFAULT_VALUE;
}
